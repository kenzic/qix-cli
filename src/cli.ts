#!/usr/bin/env node
import { CommanderError } from "commander";
import { createCli } from "./cli/app.js";
import { clean, messageOf, QixError } from "./errors.js";

const cli = createCli(process.argv.slice(2));
cli.run().catch((error: unknown) => {
  if (error instanceof CommanderError && !error.exitCode) return;
  const code =
    error instanceof QixError
      ? error.code
      : error instanceof CommanderError
        ? "INVALID_ARGUMENT"
        : ((error as NodeJS.ErrnoException)?.code ?? "QIX_ERROR");
  const message =
    error instanceof CommanderError && error.code === "commander.help"
      ? "Missing subcommand. Use --help to list available commands."
      : messageOf(error).replace(/^error:\s*/i, "");
  console.error(
    cli.json
      ? JSON.stringify({ error: { code, message } })
      : "Error: " + clean(message),
  );
  process.exitCode = 1;
});
