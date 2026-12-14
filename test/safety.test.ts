import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  addCronEntry,
  listCronEntries,
  removeCronEntries,
} from "../src/cron-store.js";
import {
  draftDir,
  draftPath,
  getScriptPath,
  privateDir,
} from "../src/paths.js";
import {
  entry,
  header,
  install,
  revisionPath,
  revisions,
  snapshot,
} from "../src/script-store.js";

let home: string;
let jobs: string;
const script = "backup";
const schedule = "0 4 * * *";

beforeEach(async () => {
  home = await mkdtemp(path.join(tmpdir(), "qix-safety-"));
  jobs = path.join(home, "jobs");
  vi.stubEnv("HOME", home);
  // No real crontab binary on the subprocess PATH.
  vi.stubEnv("PATH", home);
  await writeFile(jobs, "");
  await writeFile(
    path.join(home, "crontab"),
    `#!/bin/sh
case "$1" in
  -l) /bin/cat "$HOME/jobs" ;;
  -) /bin/cat > "$HOME/jobs" ;;
  *) exit 2 ;;
esac
`,
    { mode: 0o700 },
  );
  await install({ name: script, content: Buffer.from("echo old") });
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

it("preserves adjacent comments that happen to start with the qix header prefix", async () => {
  const job = await addCronEntry({ name: script, schedule, dryRun: true });
  const unrelated = "# qix cron: archived @ 0 4 * * *\n";
  await writeFile(jobs, unrelated + job.raw + "\n");
  const [entry] = await listCronEntries();
  expect(entry.headerLine).toBeUndefined();
  await removeCronEntries({ name: script, all: true });
  expect(await readFile(jobs, "utf8")).toBe(unrelated);
});

it("refuses to broaden cron removal when the caller supplies an empty selector", async () => {
  await addCronEntry({ name: script, schedule });
  const before = await readFile(jobs);
  for (const filter of [{}, { comment: "  " }, { schedule, comment: "" }]) {
    await expect(
      removeCronEntries({ name: script, ...filter }),
    ).rejects.toMatchObject({ code: "INVALID_ARGUMENT" });
  }
  expect(await readFile(jobs)).toEqual(before);
});

it.each(["\u0085", "\u2028", "\u2029"])(
  "rejects Unicode line separators in cron fields (%j)",
  async (separator) => {
    await expect(
      addCronEntry({
        name: script,
        schedule,
        comment: "line" + separator + "break",
      }),
    ).rejects.toMatchObject({ code: "INVALID_CRON_FIELD" });
    expect(await readFile(jobs, "utf8")).toBe("");
  },
);

it.each(["source", "destination"])(
  "keeps concurrent edits to the %s during a staged move",
  async (changed) => {
    const source = path.join(home, "source.sh");
    const destination = getScriptPath(script);
    await writeFile(source, "echo new");
    await expect(
      install({
        source,
        name: script,
        move: true,
        force: true,
        validate: async () => {
          await writeFile(
            changed === "source" ? source : destination,
            "echo concurrent edit",
          );
        },
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await readFile(source, "utf8")).toBe(
      changed === "source" ? "echo concurrent edit" : "echo new",
    );
    expect(await readFile(destination, "utf8")).toBe(
      changed === "destination" ? "echo concurrent edit" : "echo old",
    );
    expect(await revisions(script)).toEqual([]);
  },
);

it("rejects paths outside the library and drafts hard-linked to a script", async () => {
  await expect(privateDir(home)).rejects.toMatchObject({
    code: "UNSAFE_DIRECTORY",
  });
  expect(() => getScriptPath("../outside")).toThrow("Invalid script name");
  await mkdir(draftDir(script), { recursive: true, mode: 0o700 });
  await link(getScriptPath(script), draftPath(script));
  await expect(entry(script, true)).rejects.toMatchObject({
    code: "INVALID_FILE",
  });
});

it("retains the latest snapshots when the clock repeats or goes backwards", async () => {
  vi.spyOn(Date, "now")
    .mockReturnValueOnce(1700000001000)
    .mockReturnValue(1700000000000);
  for (let i = 0; i < 12; i++) {
    await writeFile(getScriptPath(script), String(i));
    await snapshot(script);
  }
  const ids = await revisions(script);
  expect(ids.length).toBe(10);
  expect(await readFile(await revisionPath(script), "utf8")).toBe("11");
  expect(await readFile(await revisionPath(script, ids[9]), "utf8")).toBe("2");
});

it("rejects unclosed or aliased metadata within the bounded header read", async () => {
  const file = getScriptPath(script);
  for (const body of [
    "description: " + "a".repeat(65536),
    "description: &description value\n# metadata: {usage: *description}",
  ]) {
    await writeFile(file, "# ---\n# " + body + "\n# ---\n");
    await expect(header(file)).rejects.toMatchObject({
      code: "INVALID_METADATA",
    });
  }
});

it("adds a new active job beside a disabled copy, then reports unchanged", async () => {
  const options = { name: script, schedule, args: ["keep  two spaces"] };
  const preview = await addCronEntry({ ...options, dryRun: true });
  const disabled = "  # " + preview.raw + "\n";
  await writeFile(jobs, disabled);
  expect((await addCronEntry(options)).status).toBe("added");
  const stored = await readFile(jobs, "utf8");
  expect(stored).toBe(
    disabled + preview.headerLine + "\n" + preview.raw + "\n",
  );
  expect((await addCronEntry(options)).status).toBe("unchanged");
  expect(await readFile(jobs, "utf8")).toBe(stored);
});

it.each(["schedule", "command"])(
  "refuses an active job with the requested marker but an edited %s",
  async (field) => {
    const options = { name: script, schedule, args: ["keep  two spaces"] };
    const { raw } = await addCronEntry(options);
    const edited =
      field === "schedule"
        ? raw.replace(schedule, "5 4 * * *")
        : raw.replace("keep  two", "keep two");
    const stored = raw + "\n" + edited + "\n";
    await writeFile(jobs, stored);
    await expect(addCronEntry(options)).rejects.toMatchObject({
      code: "CRON_CONFLICT",
    });
    expect(await readFile(jobs, "utf8")).toBe(stored);
  },
);

it("rejects an empty cron name instead of listing all jobs", async () => {
  await addCronEntry({ name: script, schedule });
  await expect(listCronEntries({ name: "" })).rejects.toMatchObject({
    code: "INVALID_NAME",
  });
});
