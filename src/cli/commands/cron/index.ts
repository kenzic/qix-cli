import type { Command } from "commander";
import {
  addCronEntry,
  CronEntry,
  listCronEntries,
  removeCronEntries,
} from "../../../cron-store.js";
import { withLock } from "../../../paths.js";
import { mutation, output, structured } from "../../output.js";

function visible(entry: CronEntry) {
  const { raw, command, ...rest } = entry;
  // Hide entire legacy shell expressions when assignments are present.
  return {
    ...rest,
    command: /^[A-Za-z_]\w*=/.test(command)
      ? "[environment and command redacted]"
      : command,
  };
}

function lines(entry: CronEntry) {
  const { headerLine, schedule, command, marker } = visible(entry);
  return [headerLine, `${schedule} ${command} # ${marker}`]
    .filter(Boolean)
    .join("\n");
}

const collect = (arg: string, prior: string[]) => [...prior, arg];

export function registerCronCommands(program: Command) {
  const cron = structured(
    program.command("cron").description("Manage user crontab jobs"),
  );
  mutation(cron.command("add <name>").description("Schedule a script"))
    .requiredOption("--schedule <expression>", "five cron fields")
    .option(
      "--arg <argument>",
      "one literal script argument (repeatable)",
      collect,
      [],
    )
    .option(
      "--env <key=value>",
      "environment assignment (repeatable, stored in plaintext)",
      collect,
      [],
    )
    .option("--comment <label>", "label for removal")
    .action(async (name, opts) => {
      const entry = await withLock(opts.dryRun, () =>
        addCronEntry({ ...opts, name, args: opts.arg }),
      );
      output(
        opts,
        visible(entry),
        opts.dryRun
          ? lines(entry)
          : `${entry.status === "unchanged" ? "Unchanged" : "Added"} cron for "${entry.scriptName}"`,
      );
    });
  structured(cron.command("list").description("List qix jobs"))
    .option("--name <name>", "filter by script")
    .action(async (opts) => {
      const entries = (await listCronEntries(opts)).map(visible);
      output(
        opts,
        entries,
        entries
          .map(
            (e) =>
              `${e.schedule} | ${e.scriptName} | ${e.command}${e.comment ? " | " + e.comment : ""}`,
          )
          .join("\n") || "No qix-managed cron entries found.",
      );
    });
  mutation(cron.command("remove <name>").description("Remove matching jobs"))
    .option("--schedule <expression>", "match schedule")
    .option("--comment <label>", "match label")
    .option("--all", "remove all jobs for this script")
    .action(async (name, opts) => {
      const { removed } = await withLock(opts.dryRun, () =>
        removeCronEntries({ ...opts, name }),
      );
      const summary = `${opts.dryRun ? "Matched" : "Removed"} ${removed.length} cron entr${removed.length === 1 ? "y" : "ies"}`;
      output(
        opts,
        { removed: removed.map(visible) },
        opts.dryRun ? [...removed.map(lines), summary].join("\n") : summary,
      );
    });
}
