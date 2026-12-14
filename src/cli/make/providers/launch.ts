import path from "node:path";
import { hasCode, QixError } from "../../../errors.js";
import { launch } from "../../../process.js";

export async function launchProvider(
  executable: string,
  override: string,
  args: string[],
  cwd: string,
) {
  const configured = process.env[override]?.trim() || executable;
  // Resolve a relative executable against the caller before changing directories.
  const bin = configured.includes(path.sep)
    ? path.resolve(configured)
    : configured;
  try {
    return await launch(bin, args, cwd);
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
    throw new QixError(
      "PROVIDER_NOT_FOUND",
      `Could not run "${bin}". Install ${executable} on PATH or set ${override} to its executable path.`,
    );
  }
}
