import { Command } from "commander";
import {
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { registerMakeCommand } from "../src/cli/commands/make.js";
import { registerLibrary } from "../src/cli/commands/library.js";

let home: string;
let input: PassThrough;
const initialExitCode = process.exitCode;

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "qix-author-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("PATH", home + path.delimiter + process.env.PATH);
  await writeFile(path.join(home, "crontab"), "#!/bin/sh\nexit 0\n", {
    mode: 0o700,
  });
  vi.stubEnv("QIX_MAKE_CLAUDE_BIN", path.join(home, "mock-claude"));
  vi.stubEnv("QIX_MAKE_CODEX_BIN", path.join(home, "mock-codex"));
  input = new PassThrough();
  vi.spyOn(process, "stdin", "get").mockReturnValue(
    input as unknown as typeof process.stdin,
  );
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(async () => {
  process.exitCode = initialExitCode;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

async function cli(...args: string[]) {
  const program = new Command().exitOverride();
  registerMakeCommand(program);
  registerLibrary(program);
  await program.parseAsync(args, { from: "user" });
}

it("keeps prompt and dry-run authoring read-only", async () => {
  Object.assign(input, { isTTY: true });
  await cli("make", "demo.sh", "--prompt", "--json");
  const result = JSON.parse(vi.mocked(console.log).mock.calls[0][0]);
  expect(result.path).toBe(path.join(home, ".qix/drafts/demo/demo.sh"));
  expect(result.prompt).toContain("qix check demo --draft");
  expect(result.prompt).toContain("wait for their answer");
  await cli("make", "demo", "--dry-run", "--json");
  expect(await readdir(home)).toEqual(["crontab"]);
});

it.each([
  ["claude-code", "mock-claude", "What should demo.sh do?"],
  ["codex", "mock-codex", "What would you like to change in demo.sh?"],
])("asks before starting %s", async (provider, bin, question) => {
  Object.assign(input, { isTTY: true });
  const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  if (provider === "codex") await cli("make", "demo", "--template");
  expect(output).not.toHaveBeenCalled();
  await writeFile(
    path.join(home, bin),
    '#!/bin/sh\nprintf "%s\\n" "$@" > "$HOME/args"\n',
    { mode: 0o700 },
  );
  const making = cli("make", "demo", "--provider", provider);
  const questions = () =>
    output.mock.calls.filter(([s]) => String(s).includes(question));
  await vi.waitFor(() => expect(questions()).toHaveLength(1));
  input.write("   \n");
  await vi.waitFor(() => expect(questions()).toHaveLength(2));
  expect(await readdir(home)).not.toContain("args");
  const request = 'Print "hello" and the literal $HOME';
  input.write(request + "\n");
  await making;
  expect(await readFile(path.join(home, "args"), "utf8")).toContain(request);
});

it("cancels on end of input without starting the provider", async () => {
  Object.assign(input, { isTTY: true });
  vi.spyOn(process.stderr, "write").mockReturnValue(true);
  input.end();
  await expect(cli("make", "demo")).rejects.toMatchObject({
    code: "CANCELLED",
  });
  expect(await readdir(home)).not.toContain(".qix");
});

it("preserves a draft created while waiting for an answer", async () => {
  Object.assign(input, { isTTY: true });
  const output = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const making = cli("make", "demo");
  await vi.waitFor(() => expect(output).toHaveBeenCalled());
  const dir = path.join(home, ".qix/drafts/demo");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, "demo.sh");
  await writeFile(file, "echo original");
  input.write("Print hello\n");
  await expect(making).rejects.toMatchObject({ code: "NAME_CONFLICT" });
  expect(await readFile(file, "utf8")).toBe("echo original");
});

it("keeps malformed configuration private and honors explicit provider overrides", async () => {
  await mkdir(path.join(home, ".qix"), { mode: 0o700 });
  const file = path.join(home, ".qix/config.json");
  await writeFile(file, "private-data");
  await expect(cli("make", "demo")).rejects.toMatchObject({
    code: "INVALID_CONFIG",
    message: expect.not.stringContaining("private-data"),
  });
  await writeFile(file, '{"provider":"codex"}');
  await writeFile(
    path.join(home, "mock-claude"),
    `#!/bin/sh
test "$1" = '--append-system-prompt-file' && test -r "$2" || exit 10
printf '%s\\n' 'touch "$HOME/ran"' > demo.sh
`,
    { mode: 0o700 },
  );
  await cli("make", "demo", "--provider", "claude-code");
  expect(process.exitCode).toBe(0);
  expect(await readdir(path.join(home, ".qix/drafts/demo"))).toEqual([
    "demo.sh",
  ]);
  expect(await readdir(path.join(home, ".qix"))).not.toContain("scripts");
  await cli("install", "demo");
  expect(
    await readFile(path.join(home, ".qix/scripts/demo.sh"), "utf8"),
  ).toContain("touch");
  expect(await readdir(home)).not.toContain("ran");
});

it("cleans up prompts after failed launches and preserves existing drafts", async () => {
  await cli("make", "demo", "--template");
  const workspace = path.join(home, ".qix/drafts/demo");
  const file = path.join(workspace, "demo.sh");
  const before = await readFile(file);
  for (const id of ["claude-code", "codex"]) {
    await expect(cli("make", "demo", "--provider", id)).rejects.toMatchObject({
      code: "PROVIDER_NOT_FOUND",
    });
  }
  expect(await readdir(workspace)).toEqual(["demo.sh"]);
  expect(await readFile(file)).toEqual(before);
});

it.each([
  ["symlink", symlink],
  ["hardlink", link],
] as const)(
  "refuses a %s to another file in the draft workspace",
  async (_, create) => {
    const workspace = path.join(home, ".qix/drafts/demo");
    await mkdir(workspace, { recursive: true, mode: 0o700 });
    const external = path.join(home, "external");
    await writeFile(external, "keep me");
    await create(external, path.join(workspace, "demo.sh"));
    await expect(cli("make", "demo", "--prompt")).rejects.toMatchObject({
      code: "NAME_CONFLICT",
    });
    await expect(cli("make", "demo")).rejects.toMatchObject({
      code: "NAME_CONFLICT",
    });
    await expect(cli("install", "demo")).rejects.toThrow();
    expect(await readFile(external, "utf8")).toBe("keep me");
  },
);

it("ignores symlink revisions and leaves the current script intact on restore preview", async () => {
  const history = path.join(home, ".qix/history/demo");
  const scripts = path.join(home, ".qix/scripts");
  await mkdir(history, { recursive: true, mode: 0o700 });
  await mkdir(scripts, { recursive: true, mode: 0o700 });
  const current = path.join(scripts, "demo.sh");
  await writeFile(current, "echo current");
  const revision = "1770000000000-a12b34";
  const fake = "1770000000001-a12b34";
  await writeFile(path.join(history, revision), "echo previous", {
    mode: 0o600,
  });
  await symlink(current, path.join(history, fake));
  await expect(cli("restore", "demo", fake, "--yes")).rejects.toMatchObject({
    code: "REVISION_NOT_FOUND",
  });
  await cli("restore", "demo", revision, "--dry-run", "--json");
  expect(await readFile(current, "utf8")).toBe("echo current");
  expect((await readdir(history)).sort()).toEqual([revision, fake]);
  await cli("restore", "demo", revision, "--yes");
  expect(await readFile(current, "utf8")).toBe("echo previous");
});
