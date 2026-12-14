import type { Command } from "commander";
import {
  lstat,
  readFile,
  readlink,
  realpath,
  rename,
  unlink,
  writeFile,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { normalizeScriptNameInput as normalize } from "../../names.js";
import {
  entry,
  install,
  resolveScriptPathByName,
  revisions,
  revisionPath,
  scriptNames,
  snapshot,
} from "../../script-store.js";
import { getScriptPath, getScriptsDir, lookup, withLock } from "../../paths.js";
import { check, doctor, validate } from "../../diagnostics.js";
import { hasCode, QixError } from "../../errors.js";
import { launch } from "../../process.js";
import { listCronEntries } from "../../cron-store.js";
import { confirm, mutation, output, structured, Options } from "../output.js";

async function guardSchedule(name: string) {
  const jobs = await listCronEntries().catch((error) => {
    if (!hasCode(error, "ENOENT")) throw error;
    return [];
  });
  const target = await lstat(getScriptPath(name));
  for (const scheduled of new Set(jobs.map((job) => job.scriptName))) {
    // Compare the entries along the chain, not just the final external target.
    let file = getScriptPath(scheduled);
    const visited = new Set<string>();
    while (!visited.has(file) && visited.size <= 40) {
      visited.add(file);
      const current = await lookup(file).catch((error) => {
        if (
          !["ENOTDIR", "ELOOP", "EACCES"].some((code) => hasCode(error, code))
        )
          throw error;
      });
      if (!current) break;
      if (target.dev === current.dev && target.ino === current.ino)
        throw new QixError(
          "SCHEDULED",
          `Remove schedules first with qix cron remove ${scheduled} --all.`,
        );
      if (!current.isSymbolicLink()) break;
      file = path.resolve(path.dirname(file), await readlink(file));
    }
  }
}

async function edit(name: string, opts: Options) {
  const file = await resolveScriptPathByName(name);
  const { linked } = await entry(name);
  const editor =
    process.env.VISUAL?.trim() || process.env.EDITOR?.trim() || "vi";
  const [bin, ...args] = (await lookup(editor))
    ? [editor]
    : editor.split(/\s+/);
  if (opts.dryRun) return output(opts, { file, editor }, "Edit " + file);
  if (opts.json)
    throw new QixError(
      "INTERACTIVE",
      "Editing requires an interactive editor.",
    );
  if (linked) {
    // Editors that save by renaming a temporary file would replace the link.
    const target = await realpath(file);
    await confirm(opts, `Edit the external target ${target} without history?`);
    if ((await realpath(file)) !== target)
      throw new QixError("EDIT_CONFLICT", "Link changed while confirming.");
    process.exitCode = await launch(bin, [...args, target]);
    return;
  }
  const temp = await mkdtemp(path.join(getScriptsDir(), ".edit-"));
  const staged = path.join(temp, name + ".sh");
  let preserve = false;
  try {
    const before = await readFile(file);
    await writeFile(staged, before, { mode: 0o600 });
    const code = await launch(bin, [...args, staged]);
    if (!(await lookup(staged))?.isFile())
      throw new QixError("INVALID_FILE", "Expected a regular edited file.");
    const changed = !before.equals(await readFile(staged));
    if (code) {
      preserve = changed;
      throw new QixError(
        "EDITOR_FAILED",
        `Editor exited with code ${code}.${changed ? " Edits saved at " + staged : ""}`,
      );
    }
    if (!changed) return;
    await withLock(false, async () => {
      if ((await entry(name)).linked || !before.equals(await readFile(file))) {
        throw new QixError("EDIT_CONFLICT", "Script changed during editing.");
      }
      await install({ name, source: staged, force: true });
    }).catch((error) => {
      preserve = true;
      throw new QixError(
        error.code ?? "EDIT_FAILED",
        `${error.message} Edits saved at ${staged}`,
      );
    });
  } finally {
    if (!preserve) await rm(temp, { recursive: true, force: true });
  }
}

export function registerLibrary(program: Command) {
  for (const cmd of ["show", "path"]) {
    structured(
      program
        .command(cmd + " <name>")
        .description(
          cmd === "show"
            ? "Inspect script source"
            : "Print absolute script path",
        ),
    )
      .option("--draft", "use the draft")
      .action(async (input, opts) => {
        const name = normalize(input);
        const file = await resolveScriptPathByName(name, opts.draft);
        const source =
          cmd === "show" ? await readFile(file, "utf8") : undefined;
        if (!opts.json && source !== undefined && !process.stdout.isTTY)
          process.stdout.write(source);
        else output(opts, { name, path: file, source }, source ?? file);
      });
  }
  mutation(
    program
      .command("edit <name>")
      .description("Open in $VISUAL, $EDITOR or vi"),
  ).action(async (name, opts) => edit(normalize(name), opts));

  mutation(
    program
      .command("remove <name>")
      .alias("rm")
      .description("Remove a script or unlink a reference"),
  ).action(async (input, opts) => {
    const name = normalize(input);
    const initial = await entry(name);
    const before = await lstat(initial.file);
    await confirm(opts, `Remove "${name}"?`);
    await withLock(opts.dryRun, async () => {
      await guardSchedule(name);
      const { file, linked } = await entry(name);
      async function assertUnchanged() {
        const current = await lookup(file);
        if (
          !current ||
          before.dev !== current.dev ||
          before.ino !== current.ino ||
          before.ctimeMs !== current.ctimeMs ||
          before.size !== current.size
        )
          throw new QixError("CONFLICT", "Script changed during removal.");
      }
      await assertUnchanged();
      if (!opts.dryRun) {
        if (!linked) {
          await snapshot(name);
          await assertUnchanged();
        }
        await unlink(file);
      }
      output(
        opts,
        { name, linked },
        `${linked ? "Unlinked" : "Removed"} "${name}"`,
      );
    });
  });

  mutation(
    program
      .command("rename <old> <new>")
      .alias("mv")
      .description("Rename an unscheduled script"),
  ).action(async (from, to, opts) => {
    const name = normalize(from),
      next = normalize(to);
    await withLock(opts.dryRun, async () => {
      const { file } = await entry(name);
      const destination = getScriptPath(next);
      await guardSchedule(name);
      if (await lookup(destination))
        throw new QixError("NAME_CONFLICT", `Script "${next}" already exists.`);
      if (!opts.dryRun) await rename(file, destination);
      output(opts, { name, next }, `Renamed "${name}" to "${next}"`);
    });
  });
  structured(
    program
      .command("check [name]")
      .description("Check Bash syntax, headers and dependencies"),
  )
    .option("--draft", "check a named draft")
    .action(async (input, opts) => {
      if (input === undefined && opts.draft)
        throw new QixError("INVALID_ARGUMENT", "Specify a draft name.");
      const results = [];
      for (const name of input === undefined
        ? await scriptNames()
        : [normalize(input)])
        results.push(await check(name, !!opts.draft));
      output(
        opts,
        results,
        results.map((r) => r.name + ": " + (r.message ?? "ok")).join("\n") ||
          "No scripts.",
      );
      if (results.some((r) => !r.ok)) process.exitCode = 1;
    });
  mutation(
    program
      .command("doctor")
      .description("Inspect global library and cron health"),
  )
    .option(
      "--fix-permissions",
      "set private permissions on managed files and directories",
    )
    .action(async (opts) => {
      if (opts.fixPermissions)
        await confirm(opts, "Set private library permissions?");
      const result = await doctor(opts.fixPermissions, opts.dryRun);
      output(
        opts,
        result,
        [
          ...result.fixed.map((file) => "Set 0700: " + file),
          ...result.issues,
        ].join("\n") || "Library healthy.",
      );
      if (!result.ok) process.exitCode = 1;
    });

  structured(
    program
      .command("history <name>")
      .description("List saved revisions, newest first"),
  ).action(async (input, opts) => {
    const ids = await revisions(normalize(input));
    output(opts, ids, ids.join("\n") || "No revisions.");
  });
  structured(
    program
      .command("diff <name> [revision]")
      .description("Compare a revision with the installed script"),
  ).action(async (input, id, opts) => {
    const name = normalize(input);
    const from = await revisionPath(name, id);
    const file = await resolveScriptPathByName(name);
    const diff = spawnSync("diff", ["-u", from, file], { encoding: "utf8" });
    if (diff.error || (diff.status !== 0 && diff.status !== 1))
      throw diff.error ?? new Error(diff.stderr);
    output(opts, { name, diff: diff.stdout }, diff.stdout || "No differences.");
  });
  mutation(
    program
      .command("restore <name> <revision>")
      .description("Recover a saved revision"),
  ).action(async (input, id, opts) => {
    const name = normalize(input);
    await confirm(opts, `Restore "${name}" from history?`);
    const result = await withLock(opts.dryRun, async () =>
      install({
        ...opts,
        name,
        source: await revisionPath(name, id),
        force: true,
      }),
    );
    output(opts, result, `Restored "${name}"`);
  });
  mutation(
    program
      .command("install <name>")
      .description("Validate and promote a draft"),
  )
    .option("-f, --force", "replace an installed script")
    .action(async (input, opts) => {
      const name = normalize(input);
      const result = await withLock(opts.dryRun, async () =>
        install({
          ...opts,
          name,
          source: await resolveScriptPathByName(name, true),
          move: true,
          validate,
        }),
      );
      output(opts, result, `Installed "${name}"`);
    });
}
