import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { MakeProvider } from "../types.js";
import { launchProvider } from "./launch.js";

export const claudeCodeProvider: MakeProvider = {
  id: "claude-code",
  description: "Claude Code CLI (claude)",
  async launch({ scriptName, prompt, cwd }) {
    const temp = await mkdtemp(path.join(cwd, ".prompt-"));
    try {
      const file = path.join(temp, "prompt.txt");
      await writeFile(file, prompt, { flag: "wx", mode: 0o600 });
      const args = [
        "--append-system-prompt-file",
        file,
        "-n",
        `qix-make:${scriptName}`,
        `Help me write a bash script for qix named "${scriptName}". Save only ./${scriptName}.sh in this draft workspace.`,
      ];
      return await launchProvider("claude", "QIX_MAKE_CLAUDE_BIN", args, cwd);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  },
};
