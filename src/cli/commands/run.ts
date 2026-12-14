import type { Command } from "commander";
import { stat } from "node:fs/promises";
import { getQixDir, getScriptsDir } from "../../paths.js";
import { resolveScriptPathByName } from "../../script-store.js";
import { runScriptWithBash } from "../../process.js";

export const registerRunCommand = (program: Command): void => {
  program
    .command("run")
    .summary("Run a script and pass all arguments")
    .description("Run a script (any args will be passed to the script)")
    .passThroughOptions()
    .argument("<name>", "script name")
    .argument("[args...]", "arguments passed to the script")
    .action(async (name: string, args: string[] = []) => {
      const scriptPath = await resolveScriptPathByName(name);
      const dirs = await Promise.all([
        stat(getQixDir()),
        stat(getScriptsDir()),
      ]);
      if (dirs.some((dir) => dir.mode & 0o020))
        console.error(
          "Warning: group members can change this library. Run qix doctor --fix-permissions.",
        );
      const exitCode = await runScriptWithBash(scriptPath, args || []);
      process.exitCode = exitCode;
    });
};
