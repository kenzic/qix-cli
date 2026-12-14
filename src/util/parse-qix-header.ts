import { parseDocument } from "yaml";
import { QixError } from "../errors.js";

export function parseQixHeader(
  content: string,
): Record<string, unknown> | null {
  // Only scan opening comments. Never interpret a heredoc or script body as metadata.
  const lines = content.split(/\r?\n/);
  let first = lines[0].startsWith("#!") ? 1 : 0;
  while (first < lines.length && !lines[first].trim()) first++;
  let start = first;
  for (; start < lines.length; start++) {
    const line = lines[start].trim();
    if (line === "# ---") break;
    if (line && !line.startsWith("#")) return null;
  }
  if (start === lines.length) return null;
  // A later divider may just separate paragraphs in ordinary shell docs.
  const explicitHeader = start === first;
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "# ---") {
      try {
        const doc = parseDocument(body.join("\n"), {
          schema: "core",
          resolveKnownTags: false,
        });
        if (doc.errors.length || doc.warnings.length) throw new Error();
        const data = doc.toJS({ maxAliasCount: 0 });
        if (data === null) return null;
        if (!data || typeof data !== "object" || Array.isArray(data))
          throw new Error();
        const meta = data.metadata;
        if (data.description == null) delete data.description;
        else if (typeof data.description === "object") throw new Error();
        else data.description = String(data.description);
        if (
          meta !== undefined &&
          (!meta || typeof meta !== "object" || Array.isArray(meta))
        )
          throw new Error();
        for (const key of ["tags", "requires", "env", "sideEffects"]) {
          const values = meta?.[key];
          if (
            values !== undefined &&
            (!Array.isArray(values) ||
              values.some((v) => typeof v !== "string"))
          )
            throw new Error();
        }
        return data;
      } catch {
        if (!explicitHeader) return null;
        throw new QixError(
          "INVALID_METADATA",
          "Invalid qix YAML header or metadata fields.",
        );
      }
    }
    if (!/^\s*#/.test(line)) break;
    body.push(line.replace(/^\s*# ?/, ""));
  }
  if (!explicitHeader) return null;
  throw new QixError(
    "INVALID_METADATA",
    "Unclosed qix header. Use commented YAML and close within 64 KiB.",
  );
}
