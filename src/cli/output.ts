import { Command } from "commander";
import { createInterface } from "node:readline/promises";
import { clean, QixError } from "../errors.js";

export interface Options {
  json?: boolean;
  yes?: boolean;
  dryRun?: boolean;
  force?: boolean;
  draft?: boolean;
}

export function structured(cmd: Command) {
  return cmd.option("--json", "write machine-readable output");
}

export function mutation(cmd: Command) {
  return structured(cmd)
    .option("--dry-run", "preview changes without writing")
    .option("-y, --yes", "accept confirmation");
}

export function output(
  opts: Options,
  result: unknown,
  message: string,
  warnings: string[] = [],
) {
  if (opts.json) {
    if (warnings.length) result = { ...(result as object), warnings };
    console.log(
      JSON.stringify(opts.dryRun ? { dryRun: true, result } : result),
    );
  } else {
    for (const warning of warnings) console.error("Warning: " + clean(warning));
    if (message) console.log(clean((opts.dryRun ? "Preview: " : "") + message));
  }
}

export async function confirm(opts: Options, question: string) {
  if (opts.dryRun || opts.yes) return;
  if (opts.json || !process.stdin.isTTY)
    throw new QixError(
      "CONFIRMATION_REQUIRED",
      "Pass --yes to confirm this operation.",
    );
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    if (!/^y(es)?$/i.test(await rl.question(clean(question) + " [y/N] ")))
      throw new QixError("CANCELLED", "Cancelled.");
  } finally {
    rl.close();
  }
}
