import type { Command } from "commander";
import { listScripts, scriptNames } from "../../script-store.js";
import { listCronEntries } from "../../cron-store.js";
import { formatListTable } from "../format.js";
import { structured, output, Options } from "../output.js";

export function registerListCommand(program: Command) {
  const list = structured(
    program.command("list").alias("ls").description("List global scripts"),
  ).option("--names", "only print names, without reading scripts");
  const search = structured(
    program
      .command("search <query>")
      .description("Search names, descriptions and tags"),
  );
  for (const cmd of [list, search]) {
    cmd.option("--plain", "one script per line").action(async (...args) => {
      const opts = cmd.opts<Options & { names?: boolean; plain?: boolean }>();
      if (opts.names) {
        const names = await scriptNames();
        return output(opts, names, names.join("\n"));
      }
      const scripts = await listScripts(cmd === search ? args[0] : "");
      if (!opts.plain && scripts.length) {
        const jobs = await listCronEntries().catch(() => undefined);
        if (jobs) {
          const scheduled = new Set(jobs.map((job) => job.scriptName));
          for (const s of scripts) s.scheduled = scheduled.has(s.name);
        }
      }
      if (opts.json) return output(opts, scripts, "");
      const lines = scripts.map((s) => ({
        ...s,
        description: s.description?.replace(/\s+/g, " "),
      }));
      output(
        opts,
        scripts,
        opts.plain
          ? lines
              .map((s) => s.name + (s.description ? " — " + s.description : ""))
              .join("\n")
          : formatListTable(lines),
      );
    });
  }
}
