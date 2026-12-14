import { spawnSync } from "node:child_process";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Command } from "commander";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerLibrary } from "../src/cli/commands/library.js";
import { completion } from "../src/completion.js";
import { check, doctor } from "../src/diagnostics.js";
import * as store from "../src/script-store.js";

let home: string, file: string;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-management-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", home + path.delimiter + process.env.PATH);
  file = path.join(home, ".qix/scripts/example.sh");
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(path.join(home, "crontab"), "#!/bin/sh\nexit 0\n", {
    mode: 0o700,
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

async function run(...args: string[]) {
  const cli = new Command();
  registerLibrary(cli);
  await cli.parseAsync(args, { from: "user" });
}

it("guards scheduled alias chains but allows independent links to the same external file", async () => {
  const target = path.join(home, "external.sh");
  await writeFile(target, "echo external\n");
  await symlink(target, file);
  const scripts = path.dirname(file);
  await symlink(target, path.join(scripts, "independent.sh"));
  const insensitive = await lstat(path.join(scripts, "EXAMPLE.sh")).catch(
    () => undefined,
  );
  await symlink(
    insensitive ? "EXAMPLE.sh" : "example.sh",
    path.join(scripts, "middle.sh"),
  );
  await symlink("middle.sh", path.join(scripts, "scheduled.sh"));
  await writeFile(
    path.join(home, "crontab"),
    '#!/bin/sh\necho "0 * * * * bash scheduled.sh # qix:scheduled:123456abcdef"\n',
  );
  for (const args of [
    ["rm", "example", "--yes"],
    ["mv", "middle", "changed"],
  ]) {
    await expect(run(...args)).rejects.toMatchObject({
      code: "SCHEDULED",
      message: expect.stringContaining("cron remove scheduled"),
    });
  }
  vi.spyOn(console, "log").mockImplementation(() => {});
  await run("rm", "independent", "--yes");
  expect(await readFile(path.join(scripts, "scheduled.sh"), "utf8")).toBe(
    "echo external\n",
  );
});

it("keeps a replacement made during the removal snapshot", async () => {
  await writeFile(file, "original");
  const snapshot = store.snapshot;
  vi.spyOn(store, "snapshot").mockImplementationOnce(async (name) => {
    await snapshot(name);
    await writeFile(file, "concurrent replacement");
  });
  await expect(run("remove", "example", "--yes")).rejects.toMatchObject({
    code: "CONFLICT",
  });
  expect(await readFile(file, "utf8")).toBe("concurrent replacement");
});

it("refuses an explicitly empty check name", async () => {
  await expect(run("check", "")).rejects.toMatchObject({
    code: "INVALID_NAME",
  });
});

it("preserves the link when its editor saves by atomic rename", async () => {
  const target = path.join(home, "external.sh");
  await writeFile(target, "echo original\n");
  await symlink(target, file);
  const editor = path.join(home, "editor");
  await writeFile(
    editor,
    '#!/bin/sh\necho edited > "$1.tmp"\nmv "$1.tmp" "$1"\n',
    { mode: 0o700 },
  );
  vi.stubEnv("VISUAL", editor);
  await run("edit", "example", "--yes");
  expect((await lstat(file)).isSymbolicLink()).toBe(true);
  expect(await readFile(target, "utf8")).toBe("edited\n");
});

it("retains the user's staged changes when an editor exits unsuccessfully", async () => {
  await writeFile(file, "echo original\n");
  const editor = path.join(home, "editor");
  await writeFile(editor, '#!/bin/sh\necho edited > "$1"\nexit 2\n', {
    mode: 0o700,
  });
  vi.stubEnv("VISUAL", editor);
  const error = await run("edit", "example").catch((e) => e);
  expect(error.code).toBe("EDITOR_FAILED");
  expect(
    await readFile(error.message.split("Edits saved at ")[1], "utf8"),
  ).toBe("edited\n");
  expect(await readFile(file, "utf8")).toBe("echo original\n");
});

it("previews permission repairs and respects an active writer", async () => {
  await writeFile(file, "true\n");
  await chmod(file, 0o755);
  const lock = path.join(home, ".qix/.write-lock");
  expect((await doctor(true, true)).fixed).toContain(file);
  expect((await lstat(file)).mode & 0o777).toBe(0o755);
  await mkdir(lock);
  expect((await doctor(true, false)).ok).toBe(false);
  expect((await lstat(file)).mode & 0o777).toBe(0o755);
  await rm(lock, { recursive: true });
  expect((await doctor(true, false)).ok).toBe(true);
  expect((await lstat(file)).mode & 0o777).toBe(0o700);
});

it("checks absolute dependencies and rejects malformed environment names without executing scripts", async () => {
  const body = "# ---\n# metadata:\n#   requires: [/bin/sh]\n# ---\nexit 9\n";
  await writeFile(file, body);
  expect(await check("example", false)).toEqual({ name: "example", ok: true });
  await writeFile(
    file,
    body.replace("requires: [/bin/sh]", "env: [INVALID=hidden]"),
  );
  const result = await check("example", false);
  expect(result.code).toBe("INVALID_METADATA");
  expect(result.message).not.toContain("hidden");
});

for (const shell of ["bash", "zsh"]) {
  const installed = spawnSync(shell, ["-c", "exit 0"]).status === 0;
  it.skipIf(!installed)(
    shell +
      " completes script names and cron options without evaluating metadata",
    () => {
      const source = completion(
        shell,
        "run add cron",
        "add remove list",
        "run",
      );
      const setup = 'qix() { [ "$*" = "list --names" ] && echo example; }\n';
      const input =
        shell === "bash"
          ? source +
            '\nCOMP_WORDS=(qix run ex); COMP_CWORD=2; _qix_completion; echo "${COMPREPLY[*]}"\nCOMP_WORDS=(qix cron list --n); COMP_CWORD=3; _qix_completion; echo "${COMPREPLY[*]}"'
          : 'compdef() { :; }; compadd() { shift; echo "$*"; }\n' +
            source +
            "\nwords=(qix run ex); CURRENT=3; _qix_completion\nwords=(qix cron list --n); CURRENT=4; _qix_completion";
      const result = spawnSync(
        shell,
        shell === "bash"
          ? ["--noprofile", "--norc", "-c", setup + input]
          : ["-f", "-c", setup + input],
        { encoding: "utf8" },
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toMatch(/^example\n--name/);
    },
  );
}
