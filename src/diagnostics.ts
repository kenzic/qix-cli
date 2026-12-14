import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, open, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { listCronEntries } from "./cron-store.js";
import { messageOf, QixError } from "./errors.js";
import {
  getQixDir,
  getScriptsDir,
  libraryRoot,
  lookup,
  privateDir,
  withLock,
} from "./paths.js";
import {
  header,
  resolveScriptPathByName,
  scriptNames,
} from "./script-store.js";

async function executable(command: string) {
  const candidates = command.includes(path.sep)
    ? [command]
    : (process.env.PATH ?? "")
        .split(path.delimiter)
        .map((dir) => path.join(dir, command));
  for (const file of candidates) {
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return true;
    } catch {
      continue;
    }
  }
  return false;
}

export async function validate(file: string) {
  const info = await header(file);
  try {
    await promisify(execFile)("bash", ["--noprofile", "--norc", "-n", file], {
      env: { PATH: process.env.PATH },
    });
  } catch (e) {
    throw new QixError("SYNTAX_CHECK_FAILED", messageOf(e));
  }
  const meta = info.metadata as
    { requires?: string[]; env?: string[] } | undefined;
  if (meta?.env?.some((key) => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)))
    throw new QixError(
      "INVALID_METADATA",
      "Expected variable names in metadata.env.",
    );
  const missing = [];
  for (const cmd of meta?.requires ?? [])
    if (!(await executable(cmd))) missing.push(cmd);
  for (const key of meta?.env ?? [])
    if (!Object.hasOwn(process.env, key) || !process.env[key])
      missing.push("$" + key);
  return missing;
}

export async function check(name: string, draft: boolean) {
  try {
    const missing = await validate(await resolveScriptPathByName(name, draft));
    if (missing.length)
      throw new QixError(
        "MISSING_DEPENDENCY",
        "Missing: " + missing.join(", "),
      );
    return { name, ok: true };
  } catch (e) {
    return {
      name,
      ok: false,
      code: (e as NodeJS.ErrnoException).code,
      message: messageOf(e),
    };
  }
}

export async function doctor(fix: boolean, dry: boolean) {
  const issues: string[] = [],
    fixed: string[] = [];
  async function permissions(file: string, directory: boolean) {
    const info = await lookup(file);
    if (!info) return;
    if (info.isSymbolicLink()) {
      if (!directory) return;
      throw new QixError(
        "UNSAFE_DIRECTORY",
        `Internal library directories cannot be symlinks: ${file}`,
      );
    }
    if (
      info.uid !== process.getuid?.() ||
      (directory ? !info.isDirectory() : !info.isFile())
    ) {
      issues.push("Unexpected owner or type: " + file);
      return;
    }
    if ((info.mode & 0o7777) !== 0o700) {
      if (fix && (directory || info.nlink === 1)) {
        if (!dry) {
          // A script or directory could have been swapped for a link since lstat.
          const handle = await open(
            file,
            constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
          );
          try {
            const current = await handle.stat();
            if (
              current.dev !== info.dev ||
              current.ino !== info.ino ||
              (!directory && current.nlink !== 1)
            )
              throw new QixError(
                "CONFLICT",
                "File changed during permission repair: " + file,
              );
            await handle.chmod(0o700);
          } finally {
            await handle.close();
          }
        }
        fixed.push(file);
      } else issues.push("Expected mode 0700: " + file);
    }
  }
  if (!(await executable("bash"))) issues.push("Bash unavailable on PATH.");
  const names = new Set<string>();
  let inventoryComplete = false;
  async function inspectScripts() {
    await permissions(getScriptsDir(), true);
    for (const name of await scriptNames()) {
      names.add(name);
      const file = path.join(getScriptsDir(), name + ".sh");
      await permissions(file, false);
      try {
        await header(await resolveScriptPathByName(name));
      } catch (e) {
        issues.push(name + ": " + messageOf(e));
      }
    }
    if (await privateDir(getScriptsDir())) {
      for (const file of await readdir(getScriptsDir())) {
        if (file.endsWith(".sh") && !names.has(file.slice(0, -3)))
          issues.push("Unrecognized entry: " + file);
      }
    }
  }
  try {
    // The library root must be safe before creating the writer lock inside it.
    await permissions(await libraryRoot(), true);
    if (await privateDir(getQixDir())) {
      if (fix && !dry) await withLock(false, inspectScripts);
      else {
        if (await lookup(path.join(getQixDir(), ".write-lock")))
          issues.push("Library lock present. Check for a running writer.");
        await inspectScripts();
      }
    }
    inventoryComplete = true;
  } catch (e) {
    issues.push(messageOf(e));
  }
  try {
    for (const job of await listCronEntries()) {
      if (job.legacyName)
        issues.push("Legacy script name in schedule: " + job.scriptName);
      else if (inventoryComplete && !names.has(job.scriptName))
        issues.push("Orphaned schedule: " + job.scriptName);
      if (job.schedule.split(/\s+/).length !== 5)
        issues.push("Legacy schedule: " + job.scriptName);
    }
  } catch (e) {
    issues.push("Cannot inspect cron: " + messageOf(e));
  }
  return { ok: !issues.length, issues, fixed };
}
