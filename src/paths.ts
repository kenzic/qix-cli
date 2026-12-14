import os from "node:os";
import path from "node:path";
import { lstat, mkdir, rmdir } from "node:fs/promises";
import { hasCode, QixError } from "./errors.js";
import { normalizeScriptNameInput } from "./names.js";

export function getQixDir(): string {
  const home = process.env.HOME || os.homedir();
  if (!path.isAbsolute(home)) throw new Error("HOME must be absolute.");
  return path.join(home, ".qix");
}

export const getScriptsDir = () => path.join(getQixDir(), "scripts");
export const getScriptPath = (name: string) =>
  path.join(getScriptsDir(), normalizeScriptNameInput(name) + ".sh");
export const draftDir = (name: string) =>
  path.join(getQixDir(), "drafts", normalizeScriptNameInput(name));
export const draftPath = (name: string) =>
  path.join(draftDir(name), normalizeScriptNameInput(name) + ".sh");
export const historyDir = (name: string) =>
  path.join(getQixDir(), "history", normalizeScriptNameInput(name));

export async function lookup(file: string) {
  try {
    return await lstat(file);
  } catch (e) {
    if (!hasCode(e, "ENOENT")) throw e;
  }
}

// Only leaf script links may point outside the library.
export async function privateDir(
  dir: string,
  create = false,
): Promise<boolean> {
  const root = getQixDir();
  if (dir !== root) {
    if (!dir.startsWith(root + path.sep) || dir !== path.resolve(dir)) {
      throw new QixError("UNSAFE_DIRECTORY", "Expected a library directory.");
    }
    if (!(await privateDir(path.dirname(dir), create))) return false;
  }
  if (create) {
    try {
      await mkdir(dir, { mode: 0o700 });
    } catch (e) {
      if (!hasCode(e, "EEXIST")) throw e;
    }
  }
  const info = await lookup(dir);
  if (!info) return false;
  if (
    !info.isDirectory() ||
    info.uid !== process.getuid?.() ||
    info.mode & 0o022
  ) {
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Expected a user-owned directory without group or other write access: ${dir}`,
    );
  }
  return true;
}

export async function withLock<T>(
  dry: boolean,
  action: () => Promise<T>,
): Promise<T> {
  if (dry) return action();
  await privateDir(getQixDir(), true);
  const lock = path.join(getQixDir(), ".write-lock");
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (e) {
    if (hasCode(e, "EEXIST"))
      throw new QixError(
        "BUSY",
        `Library busy. If no qix writer is running, remove the empty lock directory ${lock}`,
      );
    throw e;
  }
  try {
    return await action();
  } finally {
    await rmdir(lock);
  }
}
