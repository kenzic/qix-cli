import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = path.resolve("dist/cli.js");
let home: string, root: string, jobs: string, env: NodeJS.ProcessEnv;
const script = (name: string) => path.join(root, "scripts", name + ".sh");
const job = (name: string) =>
  `0 1 * * * bash demo.sh # qix:${name}:123456abcdef\n`;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-review-"));
  root = path.join(home, ".qix");
  jobs = path.join(home, "jobs");
  env = { HOME: home, PATH: home + path.delimiter + "/usr/bin:/bin" };
  await writeFile(jobs, "");
  await writeFile(
    path.join(home, "crontab"),
    `#!/bin/sh
case "$1" in
  -l) cat "$HOME/jobs" ;;
  -) cat > "$HOME/jobs" ;;
  *) exit 2 ;;
esac
`,
    { mode: 0o700 },
  );
});

afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function run(args: string[], status = 0) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd: home,
    env,
    encoding: "utf8",
    timeout: 5000,
  });
  expect(
    result.status,
    args.join(" ") + "\n" + result.stderr + result.stdout,
  ).toBe(status);
  return result;
}

async function seed(body = "echo ready\n") {
  await mkdir(path.dirname(script("demo")), { recursive: true, mode: 0o700 });
  await writeFile(script("demo"), body, { mode: 0o700 });
}

it("lets the foreground group handle a single interrupt and forwards parent-only termination", async () => {
  await seed();
  // Substitute a signal-counting process for Bash in a dedicated process group.
  await writeFile(
    path.join(home, "bash"),
    `#!${process.execPath}
process.on("SIGINT", () => console.log("interrupt"));
process.on("SIGQUIT", () => console.log("quit"));
process.on("SIGTERM", () => process.exit(19));
setTimeout(() => process.exit(2), 3000);
console.log("ready");
`,
    { mode: 0o700 },
  );
  const child = spawn(process.execPath, [cli, "run", "demo"], {
    cwd: home,
    env,
    detached: true,
    stdio: "pipe",
  });
  const closed = once(child, "close");
  let events = "";
  child.stdout.on("data", (data) => {
    events += data;
  });
  await once(child.stdout, "data");
  expect(events).toBe("ready\n");
  process.kill(-child.pid!, "SIGINT");
  await once(child.stdout, "data");
  // Signals sent only to the wrapper must not retrigger the child's trap.
  child.kill("SIGINT");
  child.kill("SIGQUIT");
  await new Promise((resolve) => setTimeout(resolve, 100));
  child.kill("SIGTERM");
  expect(await closed).toEqual([19, null]);
  expect(events).toBe("ready\ninterrupt\n");
});

it("recognizes headers after introductory comments, but stops at the first command", async () => {
  const header =
    "# ---\n# description: Backup\n# metadata:\n#   tags: [files]\n#   requires: [no_such_qix_tool]\n# ---\n";
  await seed("#!/bin/bash\n# Copyright\n\n# My tool\n" + header);
  expect(JSON.parse(run(["info", "demo", "--json"]).stdout)).toMatchObject({
    description: "Backup",
    tags: ["files"],
  });
  expect(run(["check", "demo"], 1).stdout).toContain("no_such_qix_tool");
  await seed("true\n" + header);
  expect(run(["info", "demo"]).stdout).not.toContain("Backup");
});

const decorativeComments = [
  [
    "# deploy.sh - Deploy the site\n# ---\n# Usage: deploy.sh <env>",
    "Deploy the site",
  ],
  [
    "# deploy.sh\n# ---\n# Deploys the site to production.\n# ---",
    "Deploys the site to production.",
  ],
] as const;

it.each(decorativeComments)(
  "treats decorative dividers as shell docs in %s",
  async (comments, summary) => {
    await seed(
      `#!/usr/bin/env bash\n${comments}\nset -euo pipefail\necho deploy\n`,
    );
    expect(
      JSON.parse(run(["info", "demo", "--json"]).stdout).description,
    ).toContain(summary);
    expect(JSON.parse(run(["list", "--json"]).stdout)[0].status).toBe("ok");
    run(["check", "demo"]);
  },
);

describe("blank lines before headers", () => {
  const shebang = "#!/usr/bin/env bash\n";
  const unclosed =
    "# ---\n# description: Missing close\n# metadata:\n#   requires: [no-such-tool-xyz]\necho hi\n";

  describe.each([
    ["one blank line", shebang + "\n" + unclosed],
    ["multiple whitespace lines", shebang + "\n   \n\n" + unclosed],
    [
      "invalid field type",
      shebang + "\n# ---\n# metadata:\n#   requires: jq\n# ---\necho hi\n",
    ],
    ["no shebang", "\n\n" + unclosed],
    [
      "BOM and CRLF",
      ("\uFEFF" + shebang + "\n" + unclosed).replaceAll("\n", "\r\n"),
    ],
  ])("%s", (_, body) => {
    it.each(["info", "check"])(
      "%s rejects malformed metadata",
      async (command) => {
        await seed(body);
        const result = run([command, "demo", "--json"], 1);
        const problem =
          command === "info"
            ? JSON.parse(result.stderr).error
            : JSON.parse(result.stdout)[0];
        expect(problem.code).toBe("INVALID_METADATA");
        if (body.includes("Missing close"))
          expect(problem.message).toContain("Unclosed qix header");
      },
    );
  });

  it("enforces requirements in a valid header", async () => {
    await seed(
      shebang +
        "\n# ---\n# description: Valid after blank\n# metadata:\n#   requires: [no-such-tool-xyz]\n# ---\necho hi\n",
    );
    expect(JSON.parse(run(["info", "demo", "--json"]).stdout).description).toBe(
      "Valid after blank",
    );
    expect(
      JSON.parse(run(["check", "demo", "--json"], 1).stdout)[0],
    ).toMatchObject({
      code: "MISSING_DEPENDENCY",
      message: expect.stringContaining("no-such-tool-xyz"),
    });
  });

  it.each(decorativeComments)(
    "keeps shell docs for %s",
    async (comments, summary) => {
      await seed(shebang + "\n" + comments + "\necho deploy\n");
      expect(
        JSON.parse(run(["info", "demo", "--json"]).stdout).description,
      ).toContain(summary);
      run(["check", "demo"]);
    },
  );

  it("rejects installation and preserves the malformed draft", async () => {
    const draft = JSON.parse(
      run(["make", "demo", "--template", "--json"]).stdout,
    ).path;
    const body = shebang + "\n" + unclosed;
    await writeFile(draft, body);
    const result = run(["install", "demo", "--json"], 1);
    expect(JSON.parse(result.stderr).error.code).toBe("INVALID_METADATA");
    expect(await readFile(draft, "utf8")).toBe(body);
    await expect(lstat(script("demo"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});

it("keeps explicit headers strict after a BOM and shebang", async () => {
  await seed(
    "\uFEFF#!/bin/bash\n# ---\n# description: Missing close\necho demo\n",
  );
  expect(run(["info", "demo", "--json"], 1).stderr).toContain(
    "INVALID_METADATA",
  );
});

it("accepts BOM-prefixed CRLF headers", async () => {
  await seed(
    "\uFEFF#!/bin/bash\r\n# ---\r\n# description: Available\r\n# ---\r\n",
  );
  expect(JSON.parse(run(["info", "demo", "--json"]).stdout).description).toBe(
    "Available",
  );
});

it.each(["2024", "true"])(
  "keeps metadata with a scalar description %s",
  async (value) => {
    await seed(
      `# ---\n# description: ${value}\n# metadata:\n#   tags: [tasks]\n# ---\n`,
    );
    expect(
      JSON.parse(run(["search", "tasks", "--json"]).stdout)[0],
    ).toMatchObject({ description: value, status: "ok" });
  },
);

it("promotes a valid draft with warnings while check still enforces runtime requirements", async () => {
  const draft = JSON.parse(
    run(["make", "demo", "--template", "--json"]).stdout,
  ).path;
  await writeFile(
    draft,
    "# ---\n# metadata:\n#   env: [QIX_RUNTIME_TOKEN]\n#   requires: [no_such_qix_tool]\n# ---\necho ok\n",
  );
  expect(run(["install", "demo", "--dry-run"]).stderr).toContain("Warning:");
  const result = run(["install", "demo", "--json"]);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout).warnings[0]).toContain(
    "no_such_qix_tool, $QIX_RUNTIME_TOKEN",
  );
  expect(run(["check", "demo", "--json"], 1).stdout).toContain(
    "MISSING_DEPENDENCY",
  );
  run(["make", "demo", "--template"]);
  await writeFile(draft, "# ---\n# metadata: invalid\n# ---\n");
  expect(run(["install", "demo", "--force", "--json"], 1).stderr).toContain(
    "INVALID_METADATA",
  );
  expect(await readFile(script("demo"), "utf8")).toContain("echo ok");
});

it("reads legacy group-writable directories through a root link and repairs the real directories", async () => {
  const target = path.join(home, "dotfiles", "qix");
  await mkdir(target, { recursive: true });
  await symlink(target, root);
  await seed();
  for (const dir of [target, path.join(target, "scripts")])
    await chmod(dir, 0o775);
  expect(run(["list", "--names"]).stdout).toBe("demo\n");
  expect(run(["info", "demo"]).stdout).toContain("Name: demo");
  const legacy = run(["run", "demo"]);
  expect(legacy.stdout).toBe("ready\n");
  expect(legacy.stderr).toContain("doctor --fix-permissions");
  expect(run(["mv", "demo", "other"], 1).stderr).toContain(
    "doctor --fix-permissions",
  );
  run(["doctor", "--fix-permissions", "-y"]);
  expect((await lstat(root)).isSymbolicLink()).toBe(true);
  for (const dir of [target, path.join(target, "scripts")])
    expect((await stat(dir)).mode & 0o777).toBe(0o700);
  run(["mv", "demo", "other"]);
  expect(run(["run", "other"]).stdout).toBe("ready\n");
});

it("reports a symlinked scripts directory once and leaves it blocked", async () => {
  await mkdir(root, { mode: 0o700 });
  const target = path.join(home, "external");
  await mkdir(target);
  await writeFile(path.join(target, "demo.sh"), "echo external\n");
  const scripts = path.join(root, "scripts");
  await symlink(target, scripts);
  const report = JSON.parse(run(["doctor", "--json"], 1).stdout);
  expect(report.issues).toEqual([
    `Internal library directories cannot be symlinks: ${scripts}`,
  ]);
  run(["list"], 1);
  run(["run", "demo"], 1);
});

it("does not report orphan jobs when the scripts directory cannot be inspected", async () => {
  await seed();
  await chmod(path.dirname(script("demo")), 0o777);
  await writeFile(jobs, job("demo"));
  const issues = JSON.parse(run(["doctor", "--json"], 1).stdout).issues.join(
    " ",
  );
  expect(issues).toContain("world-writable");
  expect(issues).not.toContain("Orphaned");
  expect(run(["run", "demo"], 1).stderr).toContain("world-writable");
});

it("warns on denied crontab reads for mv and rm, but refuses to write crontab", async () => {
  await seed();
  await writeFile(
    path.join(home, "crontab"),
    '#!/bin/sh\necho "You are not allowed to use this program (crontab)" >&2\nexit 1\n',
  );
  expect(run(["mv", "demo", "other"]).stderr).toContain(
    "Warning: Could not verify schedules",
  );
  expect(
    run(["cron", "add", "other", "--schedule", "0 1 * * *", "--json"], 1)
      .stderr,
  ).toContain("CRON_READ_FAILED");
  const result = run(["rm", "other", "-y", "--json"]);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout).warnings[0]).toContain("not allowed");
});

it("allows old marker labels for list and removal only", async () => {
  await seed();
  await writeFile(jobs, job("-deploy") + job("..") + job("demo"));
  expect(
    JSON.parse(run(["cron", "list", "--name", "-deploy", "--json"]).stdout)[0]
      .legacyName,
  ).toBe(true);
  expect(run(["doctor"], 1).stdout).toContain(
    "Legacy script name in schedule: ..",
  );
  expect(
    run(["cron", "add", "..", "--schedule", "0 1 * * *", "--json"], 1).stderr,
  ).toContain("INVALID_NAME");
  run(["cron", "remove", "--", "-deploy", "--all"], 1);
  expect(await readFile(jobs, "utf8")).toContain("qix:-deploy:");
  run(["cron", "remove", "--json", "--dry-run", "--all", "--", "-deploy"]);
  expect(await readFile(jobs, "utf8")).toContain("qix:-deploy:");
  run(["cron", "remove", "--all", "--", "-deploy"]);
  run(["cron", "remove", "..", "--all"]);
  expect(await readFile(jobs, "utf8")).toBe(job("demo"));
});

it("copies a link target over its registration while protecting real same-file moves", async () => {
  const file = path.join(home, "demo.sh");
  await writeFile(file, "echo original\n");
  run(["link", file]);
  run(["add", file, "--move", "--force"], 1);
  run(["add", file, "--force"]);
  expect((await lstat(script("demo"))).isFile()).toBe(true);
  await writeFile(file, "echo changed\n");
  expect(await readFile(script("demo"), "utf8")).toBe("echo original\n");
  run(["add", script("demo"), "--force"], 1);
});

it("requires explicit opt-in before creating a script under an orphaned schedule", async () => {
  await seed();
  await writeFile(jobs, job("nightly"));
  run(["make", "nightly", "--template"]);
  for (const args of [
    ["add", script("demo"), "--name", "nightly"],
    ["link", script("demo"), "--name", "nightly"],
    ["mv", "demo", "nightly"],
    ["install", "nightly"],
  ]) {
    expect(run([...args, "--json"], 1).stderr).toContain("SCHEDULED");
    await expect(lstat(script("nightly"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  }
  run(["mv", "demo", "nightly", "--force"]);
  expect(await readFile(script("nightly"), "utf8")).toBe("echo ready\n");
  run(["rm", "nightly", "-y"], 1);
});
