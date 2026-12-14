import path from "node:path";
import { QixError } from "./errors.js";

export function normalizeScriptNameInput(input: string): string {
  const name = input.replace(/\.sh$/, "");
  if (
    !/^[A-Za-z0-9._][A-Za-z0-9._-]*$/.test(name) ||
    /^\.+$/.test(name) ||
    name.endsWith(".sh")
  ) {
    throw new QixError(
      "INVALID_NAME",
      `Invalid script name "${input}". Use letters, digits, dots, underscores and dashes, without a leading dash or repeated .sh suffix.`,
    );
  }
  return name;
}

export function resolveScriptName(source: string, name?: string): string {
  const parsed = path.parse(source);
  return normalizeScriptNameInput(
    name ?? (parsed.ext === ".sh" ? parsed.base : parsed.name),
  );
}
