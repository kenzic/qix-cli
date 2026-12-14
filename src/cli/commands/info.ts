import type { Command } from "commander";
import { getScriptInfo } from "../../script-store.js";
import { formatMetadataTable, formatMetadataValue } from "../format.js";
import { structured, output } from "../output.js";

export function registerInfoCommand(program: Command) {
  structured(
    program.command("info <name>").description("Show script details and usage"),
  ).action(async (input, opts) => {
    const info = await getScriptInfo(input);
    if (opts.json) return output(opts, info, "");
    const lines = [`Name: ${info.name}`, `Path: ${info.path} (${info.kind})`];
    if (info.description) lines.push(`Description: ${info.description}`);
    if (info.metadata.usage)
      lines.push("", "Usage:", formatMetadataValue(info.metadata.usage));
    const table = formatMetadataTable(info.metadata, ["usage", "description"]);
    if (table) lines.push("", "Metadata", table);
    output(opts, info, lines.join("\n"));
  });
}
