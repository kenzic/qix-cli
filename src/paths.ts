import os from "node:os";
import path from "node:path";
import { lstat, mkdir, realpath, rmdir } from "node:fs/promises";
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

// Dotfile managers often symlink the root. Never follow nested directory links.
export async function libraryRoot() {
  const root = getQixDir();
  const info = await lookup(root);
  if (!info?.isSymbolicLink()) return root;
  if (info.uid !== process.getuid?.())
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Library link is not owned by you: ${root}`,
    );
  try {
    return await realpath(root);
  } catch {
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Cannot resolve library link: ${root}. Check its target.`,
    );
  }
}

export async function privateDir(
  dir: string,
  mode: "read" | "create" | "write" = "write",
): Promise<boolean> {
  const root = getQixDir();
  if (dir !== root) {
    if (!dir.startsWith(root + path.sep) || dir !== path.resolve(dir)) {
      throw new QixError("UNSAFE_DIRECTORY", "Expected a library directory.");
    }
    if (!(await privateDir(path.dirname(dir), mode))) return false;
  }
  if (mode === "create") {
    try {
      await mkdir(dir, { mode: 0o700 });
    } catch (e) {
      if (!hasCode(e, "EEXIST")) throw e;
    }
  }
  const target = dir === root ? await libraryRoot() : dir;
  const info = await lookup(target);
  if (!info) return false;
  if (!info.isDirectory())
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Expected a real directory: ${target}`,
    );
  if (info.uid !== process.getuid?.())
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Directory is not owned by you: ${target}`,
    );
  // 0.2.x created group-writable libraries under umask 002.
  if (info.mode & (mode === "read" ? 0o002 : 0o022)) {
    throw new QixError(
      "UNSAFE_DIRECTORY",
      `Directory is ${info.mode & 0o002 ? "world" : "group"}-writable: ${target}. Run qix doctor --fix-permissions for the library root and scripts directory.`,
    );
  }
  return true;
}

export async function withLock<T>(
  dry: boolean,
  action: () => Promise<T>,
): Promise<T> {
  if (dry) return action();
  await privateDir(getQixDir(), "create");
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
