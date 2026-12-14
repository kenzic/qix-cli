import type { Command } from "commander";
import { randomUUID } from "node:crypto";
import {
  link,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { QixError } from "../../errors.js";
import { lookup } from "../../paths.js";
import { output, structured, type Options } from "../output.js";

const bundled = new URL("../../../skills/qix/SKILL.md", import.meta.url);

async function printSkill(opts: Options) {
  const content = await readFile(bundled, "utf8");
  if (opts.json) output(opts, { name: "qix", content }, "");
  else process.stdout.write(content);
}

function agentHome(agent: string) {
  const home = os.homedir();
  switch (agent) {
    case "agents":
      return path.join(home, ".agents");
    case "codex":
      return process.env.CODEX_HOME || path.join(home, ".codex");
    case "claude-code":
    case "claude":
      return process.env.CLAUDE_CONFIG_DIR || path.join(home, ".claude");
    default:
      throw new QixError(
        "INVALID_ARGUMENT",
        "Choose agents, codex or claude-code.",
      );
  }
}

async function installSkill(agent: string, opts: Options) {
  const base = agentHome(agent);
  if (!path.isAbsolute(base))
    throw new QixError(
      "INVALID_ARGUMENT",
      "The agent home must be an absolute path.",
    );
  const skills = path.join(base, "skills");
  const dir = path.join(skills, "qix");
  const file = path.join(dir, "SKILL.md");
  const content = await readFile(bundled);

  for (const folder of [skills, dir]) {
    const info = await lookup(folder);
    if (info && !info.isDirectory())
      throw new QixError(
        "UNSAFE_DIRECTORY",
        `Expected a real directory: ${folder}`,
      );
  }
  const current = await lookup(file);
  if (current && !current.isFile())
    throw new QixError(
      "INVALID_FILE",
      `Expected a regular skill file: ${file}`,
    );
  const unchanged =
    current?.size === content.length && content.equals(await readFile(file));
  if (current && !unchanged && !opts.force)
    throw new QixError(
      "NAME_CONFLICT",
      `Different skill at ${file}. Use --force to replace it.`,
    );

  if (!opts.dryRun && !unchanged) {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const tmp = path.join(dir, ".skill-" + randomUUID());
    try {
      await writeFile(tmp, content, { flag: "wx", mode: 0o600 });
      if (current) await rename(tmp, file);
      else await link(tmp, file);
    } finally {
      await unlink(tmp).catch(() => {});
    }
  }
  const status = unchanged ? "unchanged" : current ? "updated" : "installed";
  if (opts.dryRun) {
    const action = unchanged ? "unchanged" : current ? "update" : "install";
    return output(opts, { agent, path: file, action }, `${action} ${file}`);
  }
  output(opts, { agent, path: file, status }, `Skill ${status}: ${file}`);
}

export function registerSkillCommand(program: Command) {
  const skill = structured(
    program
      .command("skill")
      .summary("Print or install the qix agent skill")
      .description(
        "Print the bundled qix agent skill or install it for this user",
      ),
  ).action(printSkill);
  structured(
    skill.command("print").description("Print SKILL.md to stdout"),
  ).action(printSkill);
  structured(
    skill
      .command("install")
      .description("Install the qix skill for the current user"),
  )
    .argument(
      "[agent]",
      "agents (~/.agents), codex (~/.codex) or claude-code (~/.claude)",
      "agents",
    )
    .option("--dry-run", "preview the destination without writing")
    .option("-f, --force", "replace a different SKILL.md")
    .action(installSkill);
}
