import type { Command } from "commander";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { normalizeScriptNameInput } from "../../names.js";
import {
  draftDir,
  draftPath,
  getQixDir,
  lookup,
  privateDir,
} from "../../paths.js";
import { QixError } from "../../errors.js";
import { buildMakeContextPrompt } from "../make/prompt.js";
import { getMakeProvider } from "../make/registry.js";
import { mutation, output } from "../output.js";

async function authoringRequest(name: string, existing: boolean) {
  const question = existing
    ? `What would you like to change in ${name}.sh?`
    : `What should ${name}.sh do?`;
  if (!process.stdin.isTTY)
    return `Ask me "${question}" and wait for my answer before writing or editing the draft.`;

  const rl = createInterface({
    input: process.stdin,
    output: process.stderr,
    prompt: question + " ",
  });
  try {
    rl.prompt();
    for await (const line of rl) {
      if (line.trim()) return `My request for ${name}.sh: ${line.trim()}`;
      rl.prompt();
    }
    throw new QixError("CANCELLED", "Cancelled.");
  } finally {
    rl.close();
  }
}

async function defaultProvider(): Promise<string> {
  const file = path.join(getQixDir(), "config.json");
  if (!(await privateDir(getQixDir()))) return "claude-code";
  const info = await lookup(file);
  if (!info) return "claude-code";
  if (!info.isFile())
    throw new QixError(
      "INVALID_CONFIG",
      "Expected a regular ~/.qix/config.json file.",
    );
  const raw = await readFile(file, "utf8");
  let config: unknown;
  try {
    config = JSON.parse(raw);
  } catch {
    throw new QixError("INVALID_CONFIG", "Invalid JSON in ~/.qix/config.json.");
  }
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new QixError(
      "INVALID_CONFIG",
      "Expected a JSON object in ~/.qix/config.json.",
    );
  if (!("provider" in config)) return "claude-code";
  if (typeof config.provider !== "string" || !config.provider.trim())
    throw new QixError(
      "INVALID_CONFIG",
      "Expected a provider name in ~/.qix/config.json.",
    );
  return config.provider.trim();
}

export function registerMakeCommand(program: Command) {
  mutation(program.command("make <name>").description("Create a global draft"))
    .option("--provider <id>", "claude-code or codex")
    .option("--template", "create a Bash scaffold without an agent")
    .option(
      "--prompt",
      "print authoring instructions without starting a provider",
    )
    .action(async (input, opts) => {
      const name = normalizeScriptNameInput(input);
      const file = draftPath(name);
      const prompt = buildMakeContextPrompt(name);
      if (opts.prompt && opts.template)
        throw new QixError(
          "INVALID_ARGUMENT",
          "Choose --prompt or --template.",
        );
      const provider =
        opts.template || opts.prompt
          ? undefined
          : getMakeProvider(opts.provider ?? (await defaultProvider()));
      if (provider && opts.json && !opts.dryRun)
        throw new QixError(
          "INTERACTIVE",
          "Use --template or --prompt for JSON output.",
        );
      const cwd = draftDir(name);
      async function inspectDraft(create: boolean) {
        if (!(await privateDir(cwd, create ? "create" : "write"))) return false;
        const existing = await lookup(file);
        if (
          existing &&
          (!existing.isFile() || existing.nlink !== 1 || opts.template)
        )
          throw new QixError(
            "NAME_CONFLICT",
            "Draft already exists or is not a standalone regular file.",
          );
        return !!existing;
      }
      const existing = await inspectDraft(!!opts.template && !opts.dryRun);
      if (opts.prompt)
        return output(opts, { name, path: file, prompt }, prompt);
      const result = { name, path: file, provider: provider?.id };
      if (opts.dryRun) return output(opts, result, "Draft " + file);
      if (!provider) {
        await writeFile(
          file,
          `#!/usr/bin/env bash
# ---
# description: ${name} script
# metadata:
#   usage: qix run ${name}
#   tags: []
#   requires: []
#   env: []
#   sideEffects: []
# ---
set -euo pipefail

log() {
  if [[ \${VERBOSE:-0} == 1 ]]; then printf '%s\\n' "$*" >&2; fi
}

# Add your implementation here.
`,
          { flag: "wx", mode: 0o600 },
        );
        return output(opts, result, "Created " + file);
      }
      const request = await authoringRequest(name, existing);
      // The workspace may have changed while waiting for terminal input.
      if ((await inspectDraft(true)) !== existing)
        throw new QixError("NAME_CONFLICT", "Draft changed. Run make again.");
      process.exitCode = await provider.launch({
        scriptName: name,
        prompt,
        request,
        cwd,
      });
    });
}
