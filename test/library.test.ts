import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const cli = path.resolve("dist/cli.js");
let home: string, env: NodeJS.ProcessEnv, scripts: string;
beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-lib-"));
  scripts = path.join(home, ".qix/scripts");
  env = { ...process.env, HOME: home, PATH: home + ":" + process.env.PATH };
  await writeFile(
    path.join(home, "crontab"),
    `#!/bin/sh
if [ "$1" = -l ]; then
  if [ -f "$HOME/jobs" ]; then cat "$HOME/jobs"; fi
  if [ -n "$CHANGE" ]; then echo '# concurrent edit' >> "$HOME/jobs"; fi
else
  cat > "$HOME/jobs"
fi
`,
    { mode: 0o700 },
  );
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function run(args: string[], input?: string, status = 0) {
  const r = spawnSync(process.execPath, [cli, ...args], {
    input,
    cwd: home,
    env,
    encoding: "utf8",
    timeout: 5000,
  });
  expect(r.status, args.join(" ") + "\n" + r.stderr + r.stdout).toEqual(status);
  return r;
}
function add(body = "echo hello\n") {
  run(["add", "-", "--name", "test.sh"], body);
}
function failure(args: string[]) {
  const r = run([...args, "--json"], undefined, 1);
  expect(r.stdout).toBe("");
  return JSON.parse(r.stderr).error.code;
}

it("supports noninteractive discovery and canonical names", async () => {
  run(["add", "-", "--name", "test", "--dry-run", "--json"]);
  await expect(lstat(path.join(home, ".qix"))).rejects.toMatchObject({
    code: "ENOENT",
  });
  add(
    "# ---\n# description: A utility\n# metadata:\n#   tags: [network]\n#   usage: qix run test\n# ---\n",
  );
  expect((await lstat(scripts)).mode & 0o777).toBe(0o700);
  expect(run(["list", "--names"]).stdout).toBe("test\n");
  expect(JSON.parse(run(["search", "NET", "--json"]).stdout)[0].name).toBe(
    "test",
  );
  expect(JSON.parse(run(["info", "test.sh", "--json"]).stdout)).toMatchObject({
    usage: "qix run test",
    kind: "managed",
    status: "ok",
  });
  expect(failure(["info", "missing"])).toBe("SCRIPT_NOT_FOUND");
  expect(failure(["info"])).toBe("INVALID_ARGUMENT");
  expect(failure(["remove", "test"])).toBe("CONFIRMATION_REQUIRED");
  expect(failure(["add", "-", "--name", "test"])).toBe("NAME_CONFLICT");
});

it("rejects aliases, invalid moves and broken targets without destroying files", async () => {
  add();
  const file = path.join(scripts, "test.sh");
  const alias = path.join(home, "other.sh");
  await symlink(file, alias);
  expect(failure(["add", alias, "--name", "test", "--force"])).toBe(
    "NAME_CONFLICT",
  );
  expect(failure(["add", alias, "--move"])).toBe("INVALID_FILE");
  expect(run(["show", "test"]).stdout).toBe("echo hello\n");
  await symlink(path.join(home, "missing"), path.join(scripts, "broken.sh"));
  expect(failure(["info", "broken"])).toBe("BROKEN_LINK");
  await symlink(home, path.join(scripts, "directory.sh"));
  run(["run", "directory"], undefined, 1);
  run(["rm", "broken", "-y"]);
  run(["rm", "directory", "-y"]);
  expect(await readFile(file, "utf8")).toBe("echo hello\n");
});

it("edits, compares, removes, and restores a private revision", async () => {
  add();
  env.VISUAL = path.join(home, "editor");
  await writeFile(env.VISUAL, "#!/bin/sh\necho 'echo edited' > \"$1\"\n", {
    mode: 0o700,
  });
  run(["edit", "test"]);
  expect(run(["diff", "test"]).stdout).toContain("+echo edited");
  const id = JSON.parse(run(["history", "test", "--json"]).stdout)[0];
  run(["rm", "test", "-y"]);
  run(["restore", "test", id, "-y"]);
  run(["mv", "test", "renamed"]);
  expect(run(["run", "renamed"]).stdout).toEqual("hello\n");
  expect(run(["path", "renamed"]).stdout.trim()).toBe(
    path.join(scripts, "renamed.sh"),
  );
}, 15000);

it("creates a private draft and validates before replacing the installed file", async () => {
  add();
  const draft = JSON.parse(
    run(["make", "test", "--template", "--json"]).stdout,
  ).path;
  expect(draft).toBe(path.join(home, ".qix/drafts/test/test.sh"));
  run(["check", "test", "--draft"]);
  await writeFile(draft, "if\n");
  expect(failure(["install", "test", "--force"])).toBe("SYNTAX_CHECK_FAILED");
  expect(run(["run", "test"]).stdout).toBe("hello\n");
  await writeFile(draft, "echo new\n");
  run(["install", "test", "--force"]);
  expect(run(["run", "test"]).stdout).toBe("new\n");
  await expect(lstat(draft)).rejects.toMatchObject({ code: "ENOENT" });
});

it("launches the configured provider in its draft directory", async () => {
  await mkdir(path.join(home, ".qix"));
  await writeFile(path.join(home, ".qix/config.json"), '{"provider":"codex"}');
  env.QIX_MAKE_CODEX_BIN = path.join(home, "mock-codex");
  await writeFile(
    env.QIX_MAKE_CODEX_BIN,
    '#!/bin/sh\npwd > "$HOME/location"\nprintf "%s" "$1" > "$HOME/prompt"\n',
    { mode: 0o700 },
  );
  run(["make", "global"]);
  expect((await readFile(path.join(home, "location"), "utf8")).trim()).toBe(
    await realpath(path.join(home, ".qix/drafts/global")),
  );
  expect(await readFile(path.join(home, "prompt"), "utf8")).toContain(
    "qix install global",
  );
});

it("validates schedule fields, quotes literal argv, redacts assignments and guards scheduled names", async () => {
  add();
  const jobs = path.join(home, "jobs");
  const original = "# unrelated\n\n0 0 * * * echo example\n";
  await writeFile(jobs, original);
  const base = ["cron", "add", "test", "--schedule"];
  for (const schedule of ["60 * * * *", "0 * * * * extra", "0 * * * *\n"]) {
    expect(failure([...base, schedule])).toBe("INVALID_SCHEDULE");
  }
  const job = [...base, "*/5 * * * mon-fri"];
  for (const field of ["--comment", "--env", "--arg"]) {
    expect(failure([...job, field, "X=line\nbreak"])).toBe(
      "INVALID_CRON_FIELD",
    );
  }
  expect(failure([...job, "--arg", "%"])).toBe("INVALID_CRON_FIELD");
  const args = [
    ...job,
    "--arg",
    "a'b",
    "--arg",
    "--flag",
    "--env",
    "TOKEN=secret",
  ];
  run(args);
  run(args);
  const stored = await readFile(jobs, "utf8");
  expect(stored.split("# qix cron:")).toHaveLength(2);
  expect(stored).toContain("'a'\\''b' '--flag'");
  expect(run(["cron", "list", "--json"]).stdout).not.toContain("secret");
  expect(failure(["mv", "test", "another"])).toBe("SCHEDULED");
  expect(failure(["rm", "test", "-y"])).toBe("SCHEDULED");
  run(["cron", "remove", "test", "--all"]);
  expect(await readFile(jobs, "utf8")).toBe(original);
  env.CHANGE = "yes";
  expect(failure(job)).toBe("CRON_CONFLICT");
}, 15000);

it("checks headers and requirements without executing and repairs permissions explicitly", async () => {
  add(
    "# ---\n# metadata:\n#   requires: [qix-missing-binary]\n# ---\nexit 18\n",
  );
  expect(run(["check", "--json"], undefined, 1).stdout).toContain(
    "MISSING_DEPENDENCY",
  );
  const file = path.join(scripts, "test.sh");
  await chmod(file, 0o755);
  run(["doctor"], undefined, 1);
  run(["doctor", "--fix-permissions", "-y"]);
  expect((await lstat(file)).mode & 0o777).toBe(0o700);
  await writeFile(file, "# ---\n# description: [broken\n# ---\n");
  expect(failure(["info", "test"])).toBe("INVALID_METADATA");
  await writeFile(file, "echo hello\n# ---\n# description: ignored\n# ---\n");
  expect(run(["info", "test"]).stdout).not.toContain("ignored");
});

it("keeps metadata out of completion and preserves script signals", async () => {
  add("# ---\n# description: '$(printf BAD)'\n# ---\nkill -TERM $$\n");
  await writeFile(
    path.join(home, "qix"),
    `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`,
    { mode: 0o700 },
  );
  const code = run(["completion", "bash"]).stdout;
  const result = spawnSync(
    "bash",
    [
      "-c",
      code +
        '\nCOMP_WORDS=(qix run "")\nCOMP_CWORD=2\n_qix_completion\nprintf "%s\\n" "\${COMPREPLY[@]}"',
    ],
    { env, encoding: "utf8" },
  );
  expect(result.stdout).toBe("test\n");
  run(["run", "test"], undefined, 143);
});

it("allows only one concurrent install and preserves the winner", async () => {
  const outcomes = await Promise.all(
    ["first", "second"].map(async (value) => {
      const child = spawn(
        process.execPath,
        [cli, "add", "-", "--name", "winner"],
        { env, cwd: home },
      );
      child.stdin.end(value);
      const [status] = await once(child, "close");
      return { value, status };
    }),
  );
  expect(outcomes.map((r) => r.status).sort()).toEqual([0, 1]);
  expect(await readFile(path.join(scripts, "winner.sh"), "utf8")).toBe(
    outcomes.find((r) => !r.status)?.value,
  );
});

it("preserves the installed script and move source if history cannot be written", async () => {
  add();
  const source = path.join(home, "test.sh");
  await writeFile(source, "echo replacement\n");
  await symlink(home, path.join(home, ".qix/history"));
  expect(failure(["add", source, "--move", "--force"])).toBe(
    "UNSAFE_DIRECTORY",
  );
  expect(await readFile(source, "utf8")).toBe("echo replacement\n");
  expect(await readFile(path.join(scripts, "test.sh"), "utf8")).toBe(
    "echo hello\n",
  );
  expect(await readdir(scripts)).toEqual(["test.sh"]);
});

it("keeps an existing file and draft after interrupting staged validation", async () => {
  add();
  run(["make", "test", "--template"]);
  const validator = path.join(home, "bash");
  // Interrupt the installer during validation, before the atomic rename.
  await writeFile(validator, '#!/bin/sh\nkill -TERM "$PPID"\nexit 1\n', {
    mode: 0o700,
  });
  const r = spawnSync(process.execPath, [cli, "install", "test", "--force"], {
    env,
    cwd: home,
    timeout: 5000,
  });
  expect(r.signal).toBe("SIGTERM");
  expect(run(["list", "--names"]).stdout).toBe("test\n");
  expect(run(["show", "test"]).stdout).toEqual("echo hello\n");
  expect(run(["show", "test", "--draft"]).stdout).toContain(
    "set -euo pipefail",
  );
});

it("never chmods or deletes a linked target", async () => {
  const target = path.join(home, "external.sh");
  await writeFile(target, "echo external\n", { mode: 0o600 });
  run(["link", target]);
  run(["doctor", "--fix-permissions", "--yes"]);
  run(["remove", "external", "-y"]);
  expect((await lstat(target)).mode & 0o777).toBe(0o600);
  expect(await readFile(target, "utf8")).toBe("echo external\n");
  expect(JSON.parse(run(["history", "external", "--json"]).stdout)).toEqual([]);
});

it("retains only the ten most recent managed revisions", async () => {
  add();
  for (let i = 0; i < 11; i++)
    run(["add", "-", "--name", "test", "--force"], "echo " + i);
  const ids = JSON.parse(run(["history", "test", "--json"]).stdout);
  expect(ids.length).toBe(10);
  const latest = path.join(home, ".qix/history/test", ids[0]);
  expect(await readFile(latest, "utf8")).toBe("echo 9");
  expect((await lstat(latest)).mode & 0o777).toBe(0o600);
}, 15000);
