import { lstat, readlink } from "node:fs/promises";
import path from "node:path";
import { listCronEntries } from "../cron-store.js";
import { hasCode, messageOf, QixError } from "../errors.js";
import { getScriptPath, getScriptsDir, lookup, privateDir } from "../paths.js";

interface Change {
  source?: string;
  destination?: string;
  force?: boolean;
}

// Check both ends of a library change while holding the writer lock. A vacant
// name can still be targeted by a crontab entry or a dangling scheduled link.
export async function guardSchedules(
  { source, destination, force }: Change,
  warnings: string[],
) {
  await privateDir(getScriptsDir());
  const target = source ? await lstat(getScriptPath(source)) : undefined;
  const vacant =
    destination && !force && !(await lookup(getScriptPath(destination)))
      ? getScriptPath(destination)
      : undefined;
  if (!target && !vacant) return;

  const jobs = await listCronEntries().catch((error) => {
    if (hasCode(error, "ENOENT")) return [];
    if (
      !["CRON_READ_FAILED", "EACCES", "EPERM"].some((code) =>
        hasCode(error, code),
      )
    )
      throw error;
    warnings.push("Could not verify schedules. " + messageOf(error));
    return [];
  });
  const names = jobs
    .filter((job) => !job.legacyName)
    .map((job) => job.scriptName);
  for (const scheduled of new Set(names)) {
    // Compare each entry in the chain, not just the final external target.
    let file = getScriptPath(scheduled);
    const visited = new Set<string>();
    while (!visited.has(file) && visited.size <= 40) {
      visited.add(file);
      // Conservatively cover case-insensitive volumes when the file doesn't exist.
      if (vacant && file.toLowerCase() === vacant.toLowerCase())
        throw new QixError(
          "SCHEDULED",
          `Creating "${destination}" would reactivate a schedule for "${scheduled}". Remove the job or pass --force to allow it.`,
        );
      const current = await lookup(file).catch((error) => {
        if (
          !["ENOTDIR", "ELOOP", "EACCES"].some((code) => hasCode(error, code))
        )
          throw error;
      });
      if (!current) break;
      if (target && target.dev === current.dev && target.ino === current.ino)
        throw new QixError(
          "SCHEDULED",
          `Remove schedules first with qix cron remove ${scheduled} --all.`,
        );
      if (!current.isSymbolicLink()) break;
      file = path.resolve(path.dirname(file), await readlink(file));
    }
  }
}
