import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const cli = path.resolve("dist/cli.js");
let home: string;
beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-agent-"));
  await writeFile(path.join(home, "crontab"), '#!/bin/sh\n[ "$1" = -l ]\n', {
    mode: 0o700,
  });
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

function invoke(args: string[], input = "") {
  const child = spawnSync(process.execPath, [cli, ...args], {
    cwd: home,
    input,
    encoding: "utf8",
    env: {
      ...process.env,
      HOME: home,
      PATH: home + path.delimiter + process.env.PATH,
    },
    timeout: 5000,
  });
  if (child.error) throw child.error;
  return child;
}

function json(args: string[], input = "", status = 0) {
  const r = invoke(args, input);
  expect(r.status, r.stderr).toBe(status);
  expect(r.stderr).toBe("");
  return JSON.parse(r.stdout);
}

function failure(args: string[], code: string) {
  const r = invoke(args);
  expect(r.status, r.stdout).toBe(1);
  expect(r.stdout).toBe("");
  expect(JSON.parse(r.stderr).error).toMatchObject({
    code,
    message: expect.any(String),
  });
}

it("groups top-level commands consistently in text and JSON help", () => {
  const help = invoke(["--help"]).stdout.trimEnd();
  expect(invoke([]).stdout.trimEnd()).toBe(help);
  expect(invoke(["help"]).stdout.trimEnd()).toBe(help);
  expect(json(["--json", "--help"]).help).toBe(help);
  const sections = help.split("\n\n").slice(3, -1).map((section) => {
    const [title] = section.split("\n");
    const names = Array.from(section.matchAll(/^  (\S+)/gm), (m) => m[1]);
    return [title, ...names];
  });
  expect(sections).toEqual([
    ["Find and inspect scripts:", "list|ls", "search", "info", "show", "path"],
    ["Run and schedule scripts:", "run", "cron"],
    [
      "Create and manage scripts:",
      "make",
      "install",
      "add",
      "link",
      "edit",
      "rename|mv",
      "remove|rm",
    ],
    ["Version history:", "history", "diff", "restore"],
    ["Checks and diagnostics:", "check", "doctor"],
    ["Tools and help:", "skill", "completion", "help"],
  ]);
  expect(help).toContain("Examples:\n  qix make");
  expect(invoke(["help", "cron"]).stdout).toContain("Commands:\n  add");
});

it("accepts JSON at either command level and keeps help machine-readable", () => {
  expect(json(["info", "--help", "--json"]).help).toContain("info");
  expect(json(["--version", "--json"]).version).toMatch(/^\d+\./);
  expect(json(["cron", "--json", "list"])).toEqual([]);
  expect(json(["--json", "cron", "list"])).toEqual([]);
  failure(["cron", "--json"], "INVALID_ARGUMENT");
  failure(["--json", "make", "demo"], "INTERACTIVE");
});

it("reports bad argument counts and prevents empty stdin from replacing a script", async () => {
  const body = "echo retained\n";
  const { path: file } = json(["--json", "add", "-", "--name", "work"], body);
  expect(
    json(["add", "-", "--name", "work", "--force", "--dry-run", "--json"]),
  ).toMatchObject({
    dryRun: true,
    result: { name: "work", source: "-", replaced: true },
  });
  failure(["--json", "rm", "work", "extra", "--yes"], "INVALID_ARGUMENT");
  failure(["add", "-", "--name", "work", "--force", "--json"], "EMPTY_INPUT");
  failure(["--json", "remove", "work"], "CONFIRMATION_REQUIRED");
  expect(await readFile(file, "utf8")).toBe(body);
  expect(json(["history", "work", "--json"])).toEqual([]);
});

it("exposes author declarations and reports failed checks on stdout", () => {
  const body = [
    "# ---",
    "# description: Check a directory",
    "# metadata:",
    "#   tags: [disk]",
    "#   requires: [qix_test_missing_executable]",
    "#   env: [QIX_TEST_DIRECTORY]",
    "#   examples: [qix run audit]",
    "#   sideEffects: [filesystem]",
    "#   custom: preserved",
    "# ---",
    "exit 93",
  ].join("\n");
  json(["add", "-", "--name", "audit", "--json"], body);
  expect(json(["--json", "info", "audit"])).toMatchObject({
    tags: ["disk"],
    requires: ["qix_test_missing_executable"],
    env: ["QIX_TEST_DIRECTORY"],
    examples: ["qix run audit"],
    sideEffects: ["filesystem"],
    metadata: { custom: "preserved" },
  });
  expect(json(["check", "audit", "--json"], "", 1)).toMatchObject([
    { ok: false, code: "MISSING_DEPENDENCY" },
  ]);
  expect(json(["--json", "search", "DISK"])).toMatchObject([
    { name: "audit", scheduled: false },
  ]);
});

it("forwards flags, empty arguments, streams, and status without interpreting script JSON", () => {
  json(
    ["--json", "add", "-", "--name", "relay"],
    'printf "<%s>\\n" "$@"\ncat\nprintf "notice\\n" >&2\nexit 23\n',
  );
  const args = ["--json", "--help", "--", "", "two words", "$HOME"];
  const result = invoke(["run", "relay", ...args], "input\n");
  expect(result.status).toBe(23);
  expect(result.stdout).toBe(
    args.map((a) => "<" + a + ">\n").join("") + "input\n",
  );
  expect(result.stderr).toBe("notice\n");
  failure(["--json", "run", "relay"], "INVALID_ARGUMENT");
  const literal = invoke([
    "cron",
    "add",
    "missing",
    "--schedule",
    "0 * * * *",
    "--arg",
    "--json",
    "--dry-run",
  ]);
  expect(literal.stderr).toMatch(/^Error: Script/);
});
