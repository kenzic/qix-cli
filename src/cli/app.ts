import { Command } from "commander";
import { QixError } from "../errors.js";
import { HELP_EXAMPLES, VERSION } from "./constants.js";
import { formatRootHelp } from "./help.js";
import { registerAddCommand } from "./commands/add.js";
import { registerCompletionCommand } from "./commands/completion.js";
import { registerCronCommands } from "./commands/cron/index.js";
import { registerInfoCommand } from "./commands/info.js";
import { registerLibrary } from "./commands/library.js";
import { registerListCommand } from "./commands/list.js";
import { registerMakeCommand } from "./commands/make.js";
import { registerRunCommand } from "./commands/run.js";
import { registerSkillCommand } from "./commands/skill.js";

export function createCli(args: string[]) {
  const program = new Command();
  // Parse errors may occur before Commander reaches the requested output flag.
  // Once parsed, rely on the option values so literal arguments stay literal.
  let json = args[0] !== "run" && args.includes("--json");
  let commandOutput = "";

  program
    .name("qix")
    .usage("[command]")
    .version(VERSION)
    .description("Manage bash scripts from a single CLI.")
    .option("--json", "use JSON for discovery and management commands")
    .allowExcessArguments(false)
    .exitOverride()
    .configureOutput({
      writeErr: () => {},
      writeOut: (text) => {
        if (json) commandOutput += text;
        else process.stdout.write(text);
      },
    })
    .addHelpText("after", HELP_EXAMPLES)
    .enablePositionalOptions()
    .hook("preAction", (_, command) => {
      json = !!command.optsWithGlobals().json;
      if (!json) return;
      if (!command.options.some((option) => option.long === "--json")) {
        throw new QixError(
          "INVALID_ARGUMENT",
          `qix ${command.name()} does not produce JSON. Omit the global --json flag.`,
        );
      }
      command.setOptionValue("json", true);
    });

  registerAddCommand(program);
  registerLibrary(program);
  registerListCommand(program);
  registerInfoCommand(program);
  registerRunCommand(program);
  registerMakeCommand(program);
  registerSkillCommand(program);
  registerCompletionCommand(program);
  registerCronCommands(program);
  // Subcommands inherit help configuration at registration time.
  program.configureHelp({ formatHelp: formatRootHelp });

  return {
    get json() {
      return json;
    },
    async run() {
      try {
        if (!args.length || (args.length === 1 && args[0] === "--json")) {
          program.outputHelp();
          return;
        }
        await program.parseAsync(args, { from: "user" });
      } finally {
        // Commander emits the main help and the examples separately.
        if (commandOutput) {
          const text = commandOutput.trimEnd();
          console.log(
            JSON.stringify(
              text === VERSION ? { version: VERSION } : { help: text },
            ),
          );
        }
      }
    },
  };
}
