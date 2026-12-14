import { spawnSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { parse } from "yaml";

const cli = path.resolve("dist/cli.js");
const bundled = await readFile("skills/qix/SKILL.md", "utf8");
let home: string;
beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-skill-"));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function run(args: string[], status = 0, env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync(process.execPath, [cli, "skill", ...args], {
    cwd: home,
    env: { HOME: home, ...env },
    encoding: "utf8",
    timeout: 5000,
  });
  expect(result.status, result.stderr).toBe(status);
  if (!status) expect(result.stderr).toBe("");
  return result;
}

it("prints just the packaged skill and leaves the home empty", async () => {
  expect(run([]).stdout).toBe(bundled);
  expect(run(["print"]).stdout).toBe(bundled);
  expect(JSON.parse(run(["--json", "print"]).stdout)).toEqual({
    name: "qix",
    content: bundled,
  });
  const [, yaml] = bundled.split(/^---$/m);
  expect(parse(yaml)).toMatchObject({
    name: "qix",
    description: expect.any(String),
  });
  expect(await readdir(home)).toEqual([]);
});

it("previews, installs, and updates only with explicit authorization", async () => {
  const file = path.join(home, ".agents/skills/qix/SKILL.md");
  const preview = JSON.parse(run(["install", "--dry-run", "--json"]).stdout);
  expect(preview).toMatchObject({
    dryRun: true,
    result: { path: file, action: "install" },
  });
  expect(await readdir(home)).toEqual([]);
  expect(JSON.parse(run(["install", "--json"]).stdout).status).toBe(
    "installed",
  );
  expect(await readFile(file, "utf8")).toBe(bundled);
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(JSON.parse(run(["install", "--json"]).stdout).status).toBe(
    "unchanged",
  );
  await writeFile(file, "custom");
  const conflict = run(["install", "--json"], 1);
  expect(JSON.parse(conflict.stderr).error.code).toBe("NAME_CONFLICT");
  const update = run(["install", "--force", "--dry-run", "--json"]);
  expect(JSON.parse(update.stdout).result.action).toBe("update");
  expect(await readFile(file, "utf8")).toBe("custom");
  run(["install", "--force"]);
  expect(await readFile(file, "utf8")).toBe(bundled);
});

it.each([
  ["codex", ".codex", "CODEX_HOME"],
  ["claude-code", ".claude", "CLAUDE_CONFIG_DIR"],
])(
  "uses the %s user directory and honors absolute overrides",
  async (agent, dir, key) => {
    run(["install", agent]);
    expect(
      await readFile(path.join(home, dir, "skills/qix/SKILL.md"), "utf8"),
    ).toBe(bundled);
    const custom = path.join(home, "custom home");
    run(["install", agent], 0, { [key]: custom });
    expect(
      await readFile(path.join(custom, "skills/qix/SKILL.md"), "utf8"),
    ).toBe(bundled);
    run(["install", agent], 1, { [key]: "relative" });
  },
);

it("rejects unknown targets and refuses to follow skill symlinks even with force", async () => {
  run(["install", "../wrong"], 1);
  expect(await readdir(home)).toEqual([]);
  const dir = path.join(home, ".agents/skills");
  await mkdir(path.dirname(dir));
  const target = path.join(home, "outside");
  await mkdir(target);
  await symlink(target, dir);
  run(["install", "--force"], 1);
  expect(await readdir(target)).toEqual([]);
  await rm(dir);
  await mkdir(dir);
  await symlink(target, path.join(dir, "qix"));
  run(["install", "--force"], 1);
  expect(await readdir(target)).toEqual([]);
  await rm(path.join(dir, "qix"));
  await mkdir(path.join(dir, "qix"));
  const original = path.join(target, "original");
  await writeFile(original, "keep");
  await symlink(original, path.join(dir, "qix/SKILL.md"));
  run(["install", "--force"], 1);
  expect(await readFile(original, "utf8")).toBe("keep");
});
