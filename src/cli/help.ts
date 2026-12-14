import { Help, type Command } from "commander";

const groups = {
  "Find and inspect scripts": ["list", "search", "info", "show", "path"],
  "Run and schedule scripts": ["run", "cron"],
  "Create and manage scripts": [
    "make",
    "install",
    "add",
    "link",
    "edit",
    "rename",
    "remove",
  ],
  "Version history": ["history", "diff", "restore"],
  "Checks and diagnostics": ["check", "doctor"],
  "Tools and help": ["skill", "completion", "help"],
};

export function formatRootHelp(program: Command, helper: Help) {
  // Let Commander render usage and options without its flat command list.
  const header = new Help();
  header.helpWidth = helper.helpWidth;
  header.visibleCommands = () => [];
  const sections = [header.formatHelp(program, header).trimEnd()];

  const commands = new Map(
    helper.visibleCommands(program).map((cmd) => [cmd.name(), cmd]),
  );
  const indent = helper.longestSubcommandTermLength(program, helper) + 4;
  function section(title: string, names: string[]) {
    const rows = [];
    for (const name of names) {
      const cmd = commands.get(name);
      if (!cmd) continue;
      commands.delete(name);
      const term = ("  " + helper.subcommandTerm(cmd)).padEnd(indent);
      const line = term + helper.subcommandDescription(cmd);
      rows.push(helper.wrap(line, helper.helpWidth || 80, indent, 20));
    }
    if (rows.length) sections.push([title + ":", ...rows].join("\n"));
  }
  for (const [title, names] of Object.entries(groups)) section(title, names);
  section("Other commands", [...commands.keys()]);
  return sections.join("\n\n") + "\n";
}
