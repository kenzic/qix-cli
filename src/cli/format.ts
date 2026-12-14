import type { ListedScript } from "../script-store.js";

export const formatListTable = (scripts: ListedScript[]): string => {
  const nameHeader = "Name";
  const descHeader = "Description";
  const nameWidth = scripts.reduce(
    (width, script) => Math.max(width, script.name.length),
    nameHeader.length,
  );
  const rows = [
    nameHeader.padEnd(nameWidth) + "  Status                " + descHeader,
    "-".repeat(nameWidth) + "  --------------------  -----------",
    ...scripts.map((s) => {
      const status = [
        s.status === "ok" ? s.kind : s.status,
        s.scheduled ? "scheduled" : "",
      ]
        .filter(Boolean)
        .join(", ");
      return (
        s.name.padEnd(nameWidth) +
        "  " +
        status.padEnd(20) +
        "  " +
        (s.description ?? "")
      );
    }),
  ];
  return rows.join("\n");
};

export const formatMetadataValue = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

export const formatMetadataTable = (
  metadata: Record<string, unknown>,
  excludeKeys: string[] = [],
): string => {
  const entries = Object.entries(metadata).filter(
    ([key]) => !excludeKeys.includes(key),
  );
  if (entries.length === 0) return "";
  const keyHeader = "Key";
  const valueHeader = "Value";
  const keys = entries.map(([k]) => k);
  const values = entries.map(([, v]) => formatMetadataValue(v));
  const keyWidth = Math.min(
    40,
    Math.max(keyHeader.length, ...keys.map((k) => k.length)),
  );
  const valueWidth = Math.min(
    80,
    Math.max(valueHeader.length, ...values.map((s) => s.length)),
  );
  const pad = (s: string, w: number) => s.padEnd(w);
  const sep = "-".repeat(keyWidth) + "  " + "-".repeat(valueWidth);
  const rows = [
    pad(keyHeader, keyWidth) + "  " + pad(valueHeader, valueWidth),
    sep,
    ...entries.map(
      ([k, v]) => pad(k, keyWidth) + "  " + formatMetadataValue(v),
    ),
  ];
  return rows.join("\n");
};
