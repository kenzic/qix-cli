import path from "node:path";
import { constants, type Stats } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  access,
  link,
  open,
  readdir,
  realpath,
  rename,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { normalizeScriptNameInput } from "./names.js";
import {
  draftPath,
  getScriptPath,
  getScriptsDir,
  historyDir,
  lookup,
  privateDir,
} from "./paths.js";
import { hasCode, QixError } from "./errors.js";

export interface ListedScript {
  name: string;
  description?: string;
  kind: "linked" | "managed";
  status: "ok" | "broken" | "invalid";
  scheduled?: boolean;
}

export async function readable(file: string) {
  try {
    const info = await stat(file);
    if (!info.isFile())
      throw new QixError("INVALID_FILE", `Expected a regular file: ${file}`);
    await access(file, constants.R_OK);
    return info;
  } catch (e) {
    if (hasCode(e, "ENOENT"))
      throw new QixError(
        "SOURCE_NOT_FOUND",
        `Source script not found: ${file}`,
      );
    throw e;
  }
}

export async function entry(name: string, draft = false) {
  const file = draft ? draftPath(name) : getScriptPath(name);
  await privateDir(path.dirname(file), draft ? "write" : "read");
  const info = await lookup(file);
  if (!info)
    throw new QixError(
      "SCRIPT_NOT_FOUND",
      `Script "${name}" not found.${draft ? " Expected a draft." : ""}`,
    );
  if (!info.isFile() && !(info.isSymbolicLink() && !draft))
    throw new QixError("INVALID_FILE", `Invalid script type: ${file}`);
  if (draft && info.nlink !== 1)
    throw new QixError("INVALID_FILE", "Draft must be a standalone file.");
  return { file, linked: info.isSymbolicLink() };
}

export async function resolveScriptPathByName(input: string, draft = false) {
  const { file, linked } = await entry(normalizeScriptNameInput(input), draft);
  try {
    await readable(file);
  } catch (e) {
    if (linked)
      throw new QixError(
        "BROKEN_LINK",
        `Link does not resolve to a readable regular file: ${file}`,
      );
    throw e;
  }
  return file;
}

export async function header(file: string) {
  // Running scripts and completing names never need to load the YAML parser.
  const { parseScriptInfo } = await import("./util/parse-script-info.js");
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!(await handle.stat()).isFile())
      throw new QixError("INVALID_FILE", "Expected regular file.");
    const buf = Buffer.alloc(65536);
    const { bytesRead } = await handle.read(buf);
    return parseScriptInfo(buf.toString("utf8", 0, bytesRead));
  } finally {
    await handle.close();
  }
}

export async function getScriptInfo(input: string) {
  const name = normalizeScriptNameInput(input);
  const file = await resolveScriptPathByName(name);
  const info = await header(file);
  const meta = (info.metadata ?? {}) as Record<string, unknown>;
  const kind = (await lookup(file))?.isSymbolicLink() ? "linked" : "managed";
  const { usage, tags, requires, env, examples, sideEffects } = meta;
  return {
    ...info,
    metadata: meta,
    usage,
    tags,
    requires,
    env,
    examples,
    sideEffects,
    description: info.description,
    name,
    path: file,
    kind,
    status: "ok",
  } as const;
}

export async function scriptNames() {
  if (!(await privateDir(getScriptsDir(), "read"))) return [];
  const entries = await readdir(getScriptsDir(), { withFileTypes: true });
  return entries
    .flatMap((item) => {
      if (
        !(item.isFile() || item.isSymbolicLink()) ||
        !item.name.endsWith(".sh")
      )
        return [];
      const name = item.name.slice(0, -3);
      try {
        return normalizeScriptNameInput(name) === name ? [name] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => a.localeCompare(b));
}

export async function listScripts(query = "") {
  const names = await scriptNames();
  const results: ListedScript[] = [];
  for (let i = 0; i < names.length; i += 12) {
    const batch = await Promise.all(
      names.slice(i, i + 12).map(async (name) => {
        const item: ListedScript = { name, kind: "managed", status: "ok" };
        let tags: string[] = [];
        try {
          if ((await entry(name)).linked) item.kind = "linked";
          const info = await getScriptInfo(name);
          if (typeof info.description === "string")
            item.description = info.description.trim();
          tags = (info.metadata.tags ?? []) as string[];
        } catch (e) {
          item.status = hasCode(e, "INVALID_METADATA") ? "invalid" : "broken";
        }
        if (
          [name, item.description ?? "", ...tags].some((s) =>
            s.toLowerCase().includes(query.toLowerCase()),
          )
        )
          return item;
      }),
    );
    for (const item of batch) if (item) results.push(item);
  }
  return results;
}

export async function revisions(name: string) {
  const dir = historyDir(name);
  if (!(await privateDir(dir))) return [];
  return (await readdir(dir, { withFileTypes: true }))
    .filter((item) => item.isFile() && /^\d{13}-[a-f0-9-]+$/.test(item.name))
    .map((item) => item.name)
    .sort()
    .reverse();
}

export async function revisionPath(name: string, revision?: string) {
  const ids = await revisions(name);
  const id = revision ?? ids[0];
  if (!ids.includes(id))
    throw new QixError(
      "REVISION_NOT_FOUND",
      `No matching revision for "${name}".`,
    );
  return path.join(historyDir(name), id);
}

function sameVersion(current: Stats | undefined, expected: Stats) {
  return (
    current?.dev === expected.dev &&
    current.ino === expected.ino &&
    current.ctimeMs === expected.ctimeMs &&
    current.size === expected.size
  );
}

// Reopen only the inspected file, without blocking on a replacement FIFO.
async function readVersion(file: string, expected: Stats) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!sameVersion(await handle.stat(), expected))
      throw new QixError("CONFLICT", `File changed before reading: ${file}`);
    const content = await handle.readFile();
    if (!sameVersion(await handle.stat(), expected))
      throw new QixError("CONFLICT", `File changed while reading: ${file}`);
    return content;
  } finally {
    await handle.close();
  }
}

export async function snapshot(name: string) {
  const file = getScriptPath(name);
  const info = await lookup(file);
  if (!info?.isFile()) return;
  const dir = historyDir(name);
  await privateDir(dir, "create");
  // Preserve chronological ordering even when two revisions share a millisecond.
  const prior = await revisions(name);
  const last = Number(prior[0]?.slice(0, 13) ?? 0);
  const id = Math.max(Date.now(), last + 1) + "-" + randomUUID();
  const tmp = path.join(dir, "." + id);
  try {
    await writeFile(tmp, await readVersion(file, info), {
      mode: 0o600,
      flag: "wx",
    });
    await rename(tmp, path.join(dir, id));
  } finally {
    await unlink(tmp).catch(() => {});
  }
  for (const old of prior.slice(9)) await unlink(path.join(dir, old));
}

interface InstallOptions {
  name: string;
  source?: string;
  content?: Buffer;
  move?: boolean;
  linked?: boolean;
  force?: boolean;
  dryRun?: boolean;
  validate?: (file: string) => Promise<void>;
}

// Caller holds the library lock. Keep staged files off the discovery path.
export async function install(opts: InstallOptions) {
  const { source, linked, move, dryRun } = opts;
  const name = normalizeScriptNameInput(opts.name);
  const file = getScriptPath(name);
  await privateDir(getScriptsDir(), dryRun ? "write" : "create");
  const existing = await lookup(file);
  if (existing && !opts.force)
    throw new QixError(
      "NAME_CONFLICT",
      `Script "${name}" already exists. Use --force to overwrite.`,
    );
  if (existing && !existing.isFile() && !existing.isSymbolicLink())
    throw new QixError("INVALID_FILE", `Cannot replace ${file}`);
  if (opts.content?.length === 0)
    throw new QixError("EMPTY_INPUT", "No script content received on stdin.");
  let src: Stats | undefined;
  if (source) {
    src = await readable(source);
    if (move && (await lookup(source))?.isSymbolicLink())
      throw new QixError(
        "INVALID_FILE",
        "Cannot move a symlink. Use link or copy.",
      );
    if (
      move &&
      (await privateDir(getScriptsDir())) &&
      path.dirname(await realpath(source)) === (await realpath(getScriptsDir()))
    ) {
      throw new QixError(
        "INVALID_FILE",
        "Use qix rename to move a managed script.",
      );
    }
    // Copying the target over a link replaces the link itself. Moving that
    // target or linking the destination to itself would still be destructive.
    const dest =
      existing?.isSymbolicLink() && (linked || move)
        ? await stat(file).catch((e) => {
            if (!hasCode(e, "ENOENT")) throw e;
          })
        : existing;
    const sourceEntry = existing?.isSymbolicLink()
      ? await lookup(source)
      : undefined;
    if (
      (dest && src.dev === dest.dev && src.ino === dest.ino) ||
      (existing &&
        sourceEntry?.dev === existing.dev &&
        sourceEntry.ino === existing.ino)
    )
      throw new QixError(
        "NAME_CONFLICT",
        "Source and destination refer to the same file.",
      );
  }
  const result = {
    name,
    path: file,
    kind: linked ? "linked" : "managed",
    replaced: !!existing,
  };
  if (dryRun) {
    if (source) await opts.validate?.(source);
    return result;
  }
  if (linked && !existing) {
    await symlink(source!, file);
    return result;
  }
  const tmp = path.join(getScriptsDir(), ".stage-" + randomUUID());
  try {
    if (linked) await symlink(source!, tmp);
    else
      await writeFile(tmp, opts.content ?? (await readVersion(source!, src!)), {
        flag: "wx",
        mode: 0o700,
      });
    await opts.validate?.(tmp);
    if (move && !sameVersion(await lookup(source!), src!))
      throw new QixError(
        "CONFLICT",
        "Move source changed during installation.",
      );
    if (existing) {
      if (!sameVersion(await lookup(file), existing))
        throw new QixError(
          "CONFLICT",
          "Destination changed during installation.",
        );
      await snapshot(name);
      if (!sameVersion(await lookup(file), existing))
        throw new QixError("CONFLICT", "Destination changed during backup.");
      await rename(tmp, file);
    } else {
      // link(2) publishes without replacing a concurrently created destination.
      await link(tmp, file);
    }
  } finally {
    await unlink(tmp).catch(() => {});
  }
  if (move) {
    try {
      const current = await lookup(source!);
      if (!sameVersion(current, src!)) {
        throw new Error("Source changed.");
      }
      await unlink(source!);
    } catch {
      throw new QixError(
        "SOURCE_RETAINED",
        `Installed "${name}" but could not remove source ${source}.`,
      );
    }
  }
  return result;
}
