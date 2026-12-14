import type { Command } from "commander";
import { completion } from "../../completion.js";

export function registerCompletionCommand(program: Command) {
  program
    .command("completion [shell]")
    .description("Print Bash or Zsh completion")
    .action((shell = "bash") => {
      const names = (commands: readonly Command[]) =>
        commands.flatMap((c) => [c.name(), ...c.aliases()]).join(" ");
      const installed = program.commands.filter(
        (cmd) =>
          !["make", "install"].includes(cmd.name()) &&
          ["name", "old"].includes(cmd.registeredArguments[0]?.name()),
      );
      console.log(
        completion(
          shell,
          names(program.commands) + " help",
          names(program.commands.find((c) => c.name() === "cron")!.commands),
          names(installed),
        ),
      );
    });
}
