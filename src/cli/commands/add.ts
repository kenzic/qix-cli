import type { Command } from "commander";
import path from "node:path";
import { buffer } from "node:stream/consumers";
import { guardSchedules } from "../schedules.js";
import { install } from "../../script-store.js";
import { resolveScriptName } from "../../names.js";
import { QixError } from "../../errors.js";
import { withLock } from "../../paths.js";
import { mutation, output, Options } from "../output.js";

export function registerAddCommand(program: Command) {
  for (const linked of [false, true]) {
    const cmd = mutation(program.command(linked ? "link" : "add"))
      .description(
        linked
          ? "Link an external script"
          : "Copy a script into the library or read - from stdin",
      )
      .argument("<script>")
      .option("--name <name>", "script name")
      .option("-f, --force", "replace an existing script");
    if (!linked)
      cmd
        .summary("Copy a script or read from stdin with -")
        .option("--move", "delete the source after installing");
    cmd.action(
      async (
        input: string,
        opts: Options & { name?: string; move?: boolean },
      ) => {
        const stdin = input === "-";
        if (stdin && (linked || !opts.name || opts.move))
          throw new QixError(
            "INVALID_ARGUMENT",
            "Use qix add - --name <name> without --move.",
          );
        const name = resolveScriptName(input, opts.name);
        if (stdin && opts.json && !opts.dryRun && process.stdin.isTTY)
          throw new QixError(
            "INPUT_REQUIRED",
            "Pipe a Bash script into qix add - when using --json.",
          );
        const source = stdin ? undefined : path.resolve(input);
        const content =
          stdin && !opts.dryRun ? await buffer(process.stdin) : undefined;
        const warnings: string[] = [];
        const result = await withLock(!!opts.dryRun, async () => {
          await guardSchedules(
            { destination: name, force: opts.force },
            warnings,
          );
          return install({ ...opts, source, content, linked, name });
        });
        output(
          opts,
          { ...result, source: source ?? "-", move: !!opts.move },
          `${linked ? "Linked" : opts.move ? "Moved" : "Added"} "${name}"`,
          warnings,
        );
      },
    );
  }
}
