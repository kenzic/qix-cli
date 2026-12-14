import { parseDocument } from "yaml";
import { QixError } from "../errors.js";

export function parseQixHeader(
  content: string,
): Record<string, unknown> | null {
  const lines = content
    .replace(/^#![^\n]*\n/, "")
    .trimStart()
    .split(/\r?\n/);
  if (lines[0].trim() !== "# ---") return null;
  const body: string[] = [];
  for (const line of lines.slice(1)) {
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
        if (
          data.description !== undefined &&
          typeof data.description !== "string"
        )
          throw new Error();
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
        throw new QixError(
          "INVALID_METADATA",
          "Invalid qix YAML header or metadata fields.",
        );
      }
    }
    if (!/^\s*#/.test(line)) break;
    body.push(line.replace(/^\s*# ?/, ""));
  }
  throw new QixError(
    "INVALID_METADATA",
    "Unclosed qix header. Use commented YAML and close within 64 KiB.",
  );
}
