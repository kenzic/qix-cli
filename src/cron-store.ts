import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { normalizeScriptNameInput } from "./names.js";
import { QixError } from "./errors.js";
import { resolveScriptPathByName } from "./script-store.js";
import { getScriptsDir, privateDir } from "./paths.js";

const QIX_MARKER_PREFIX = "qix:";

export interface CronEntry {
  schedule: string;
  command: string;
  marker: string;
  scriptName: string;
  legacyName?: boolean;
  comment?: string;
  hash: string;
  /** Human-readable line above the cron line (also removed on `cron remove`). */
  headerLine?: string;
  raw: string;
}

export interface AddCronOptions {
  name: string;
  schedule: string;
  args?: string[];
  env?: string[];
  comment?: string;
  dryRun?: boolean;
}

export interface RemoveCronOptions {
  name: string;
  schedule?: string;
  comment?: string;
  all?: boolean;
  dryRun?: boolean;
}

export interface ListCronOptions {
  name?: string;
}

function checkField(field: string, index: number): boolean {
  const [min, max] = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ][index];
  const names =
    index === 3
      ? "jan feb mar apr may jun jul aug sep oct nov dec"
      : index === 4
        ? "sun mon tue wed thu fri sat"
        : "";
  function value(token: string) {
    if (/^\d+$/.test(token)) return Number(token);
    const n = names ? names.split(" ").indexOf(token.toLowerCase()) : -1;
    return n < 0 ? -1 : n + min;
  }
  return field.split(",").every((part) => {
    const match = /^(\*|[a-zA-Z]+|\d+)(?:-([a-zA-Z]+|\d+))?(?:\/(\d+))?$/.exec(
      part,
    );
    if (!match) return false;
    const [, start, end, step] = match;
    if (step && (+step < 1 || +step > max + 1 || (!end && start !== "*")))
      return false;
    if (start === "*") return !end;
    const low = value(start),
      high = value(end ?? start);
    return min <= low && low <= high && high <= max;
  });
}

function assertCronSchedule(schedule: string): string {
  const parts = schedule.trim().split(/[ \t]+/);
  if (
    /[^\x20-\x7e\t]/.test(schedule) ||
    parts.length !== 5 ||
    !parts.every(checkField)
  ) {
    throw new QixError("INVALID_SCHEDULE", "Expected five valid cron fields.");
  }
  return parts.join(" ");
}

function shellEscapeSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function parseEnvAssignments(envValues: string[] = []): string {
  if (envValues.length === 0) return "";

  const assignments: string[] = [];
  for (const value of envValues) {
    if (!value.includes("=")) {
      throw new QixError(
        "INVALID_CRON_FIELD",
        "Invalid --env assignment. Expected KEY=VALUE.",
      );
    }
    const [key, ...parts] = value.split("=");
    if (!key || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      throw new QixError(
        "INVALID_CRON_FIELD",
        "Invalid environment variable name.",
      );
    }
    assignments.push(`${key}=${shellEscapeSingleQuote(parts.join("="))}`);
  }

  return assignments.join(" ");
}

function makeHash(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 12);
}

/** True if this token begins the command portion of a crontab line (after time fields). */
function looksLikeCronCommandStart(token: string): boolean {
  if (!token) return false;
  if (/^(bash|sh|zsh|dash|env|nohup|run-parts|nice|sudo)$/i.test(token)) {
    return true;
  }
  if (token.startsWith("/") || token.startsWith("./")) return true;
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) return true;
  return false;
}

/**
 * Split a cron line (without the trailing `# qix:...` marker) into schedule + command.
 * Supports 5-field (Vixie) and legacy 6-field schedules.
 */
function splitScheduleAndCommand(lineWithoutMarker: string): {
  schedule: string;
  command: string;
} | null {
  const tokens = lineWithoutMarker.trim().split(/\s+/);
  if (tokens.length < 6) return null;

  const trySplit = (
    fieldCount: number,
  ): { schedule: string; command: string } | null => {
    if (tokens.length < fieldCount + 1) return null;
    const schedule = tokens.slice(0, fieldCount).join(" ");
    const command = lineWithoutMarker.replace(
      new RegExp("^" + "(?:\\S+\\s+){" + fieldCount + "}"),
      "",
    );
    return { schedule, command };
  };

  const five = trySplit(5);
  if (five && looksLikeCronCommandStart(tokens[5])) {
    return five;
  }

  const six = trySplit(6);
  if (six && tokens.length > 6 && looksLikeCronCommandStart(tokens[6])) {
    return six;
  }

  if (five) return five;
  return null;
}

// Legacy identifiers are only labels for existing jobs, never filesystem paths.
function cronLabel(input: string) {
  try {
    return { scriptName: normalizeScriptNameInput(input) };
  } catch (error) {
    if (!/^[A-Za-z0-9._-]+$/.test(input)) throw error;
    return { scriptName: input, legacyName: true };
  }
}

function parseQixMarker(marker: string): {
  scriptName: string;
  legacyName?: boolean;
  comment?: string;
  hash: string;
} | null {
  if (!marker.startsWith(QIX_MARKER_PREFIX)) return null;
  const rest = marker.slice(QIX_MARKER_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length < 2) return null;
  const scriptName = parts[0]?.trim();
  const hash = parts[parts.length - 1]?.trim();
  if (!scriptName || !/^[a-f0-9]{12}$/.test(hash)) return null;

  if (!/^[A-Za-z0-9._-]+$/.test(scriptName)) return null;
  const comment =
    parts.length > 2
      ? parts
          .slice(1, parts.length - 1)
          .join(":")
          .trim()
      : "";

  return { ...cronLabel(scriptName), hash, comment: comment || undefined };
}

function parseQixCronLine(line: string): CronEntry | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  const markerMatch = trimmed.match(/\s+#\s*(qix:[^\s].*)$/);
  if (!markerMatch) return null;

  const marker = markerMatch[1].trim();
  const markerData = parseQixMarker(marker);
  if (!markerData) return null;

  const lineWithoutMarker = trimmed.slice(0, markerMatch.index).trim();
  const split = splitScheduleAndCommand(lineWithoutMarker);
  if (!split) return null;

  const { schedule, command } = split;

  return {
    schedule,
    command,
    marker,
    ...markerData,
    raw: line,
  };
}

function buildQixCronHeaderLine(
  scriptName: string,
  schedule: string,
  label?: string,
): string {
  const labelPart = label ? ` — ${label}` : "";
  return `# qix cron: ${scriptName} @ ${schedule}${labelPart}`;
}

// A user may have moved jobs around or added their own nearby comments.
function matchingHeader(line: string | undefined, entry: CronEntry) {
  if (!line) return undefined;
  const expected = buildQixCronHeaderLine(
    entry.scriptName,
    entry.schedule,
    entry.comment,
  );
  return normalizeCronScheduleExpr(line) === normalizeCronScheduleExpr(expected)
    ? line.trim()
    : undefined;
}

function runCrontab(
  args: string[],
  stdinData?: string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn("crontab", args, {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, LC_ALL: "C" },
    });

    child.stdin.on("error", reject);
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.once("error", (error: Error) => {
      reject(error);
    });
    child.once("close", (code: number | null) => {
      resolve({ stdout, stderr, code: typeof code === "number" ? code : 1 });
    });

    if (stdinData !== undefined) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();
  });
}

async function readCrontabLines(): Promise<string[]> {
  const result = await runCrontab(["-l"]);
  if (result.code === 0) {
    const text = result.stdout;
    return text === "" ? [] : text.replace(/\n$/, "").split("\n");
  }

  const noCrontab =
    result.code === 1 &&
    /^(?:crontab: )?no crontab for [^\r\n]+$/i.test(
      (result.stderr || result.stdout).trim(),
    );
  if (noCrontab) return [];

  throw new QixError(
    "CRON_READ_FAILED",
    result.stderr.trim() || "Failed to read crontab.",
  );
}

async function writeCrontabLines(
  lines: string[],
  before: string[],
): Promise<void> {
  if (JSON.stringify(await readCrontabLines()) !== JSON.stringify(before)) {
    throw new QixError(
      "CRON_CONFLICT",
      "Crontab changed during update. Retry.",
    );
  }
  const content = lines.length > 0 ? `${lines.join("\n")}\n` : "";
  const result = await runCrontab(["-"], content);
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || "Failed to write crontab.");
  }
}

function buildMarker(
  name: string,
  comment: string | undefined,
  hash: string,
): string {
  if (!comment) return `${QIX_MARKER_PREFIX}${name}:${hash}`;
  return `${QIX_MARKER_PREFIX}${name}:${comment}:${hash}`;
}

export async function listCronEntries(
  options: ListCronOptions = {},
): Promise<CronEntry[]> {
  const filterName =
    options.name === undefined ? undefined : cronLabel(options.name).scriptName;
  const lines = await readCrontabLines();
  const entries: CronEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const entry = parseQixCronLine(lines[i]);
    if (!entry || (filterName !== undefined && entry.scriptName !== filterName))
      continue;
    const headerLine = matchingHeader(lines[i - 1], entry);
    entries.push({ ...entry, headerLine });
  }

  return entries;
}

export async function addCronEntry(
  options: AddCronOptions,
): Promise<CronEntry & { status: "preview" | "added" | "unchanged" }> {
  const schedule = assertCronSchedule(options.schedule);
  await privateDir(getScriptsDir());
  const scriptPath = await resolveScriptPathByName(options.name);
  const scriptName = path.basename(scriptPath, ".sh");
  const envPrefix = parseEnvAssignments(options.env);
  const args = options.args ?? [];
  for (const field of [
    scriptPath,
    ...args,
    ...(options.env ?? []),
    options.comment ?? "",
  ]) {
    if (
      /[%\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(field) ||
      /#\s*qix:/.test(field)
    ) {
      throw new QixError(
        "INVALID_CRON_FIELD",
        "Cron fields cannot contain %, control characters or qix markers.",
      );
    }
  }
  const argsSuffix = args
    .map((arg) => " " + shellEscapeSingleQuote(arg))
    .join("");
  const commandCore = `bash ${shellEscapeSingleQuote(scriptPath)}${argsSuffix}`;
  const command = envPrefix ? `${envPrefix} ${commandCore}` : commandCore;
  const normalizedComment = options.comment?.trim();
  const hash = makeHash(`${schedule}|${command}|${normalizedComment || ""}`);
  const marker = buildMarker(scriptName, normalizedComment, hash);
  const raw = `${schedule} ${command} # ${marker}`;
  const headerLine = buildQixCronHeaderLine(
    scriptName,
    schedule,
    normalizedComment,
  );

  const entry: CronEntry = {
    schedule,
    command,
    marker,
    scriptName,
    comment: normalizedComment || undefined,
    hash,
    headerLine,
    raw,
  };

  if (options.dryRun) {
    return { ...entry, status: "preview" };
  }

  const lines = await readCrontabLines();
  let exists = false;
  for (const line of lines) {
    const active = parseQixCronLine(line);
    if (active?.marker !== marker) continue;
    if (active.schedule !== schedule || active.command !== command)
      throw new QixError(
        "CRON_CONFLICT",
        `The tagged job for "${scriptName}" was edited. Review it with qix cron list before retrying.`,
      );
    exists = true;
  }
  if (exists) return { ...entry, status: "unchanged" };
  await writeCrontabLines([...lines, headerLine, raw], lines);
  return { ...entry, status: "added" };
}

function normalizeCronScheduleExpr(expr: string): string {
  return expr.trim().split(/\s+/).join(" ");
}

function shouldRemoveEntry(
  entry: CronEntry,
  targetName: string,
  options: RemoveCronOptions,
): boolean {
  if (entry.scriptName !== targetName) return false;
  if (options.all) return true;
  if (
    options.schedule &&
    normalizeCronScheduleExpr(entry.schedule) !==
      normalizeCronScheduleExpr(options.schedule)
  ) {
    return false;
  }
  if (options.comment && (entry.comment || "") !== options.comment.trim()) {
    return false;
  }
  return true;
}

export async function removeCronEntries(
  options: RemoveCronOptions,
): Promise<{ removed: CronEntry[] }> {
  const filters = [options.schedule, options.comment].filter(
    (value) => value !== undefined,
  );
  if (!options.all && !filters.length)
    throw new QixError(
      "INVALID_ARGUMENT",
      "Specify --all, --schedule, or --comment to remove entries.",
    );
  if (options.all && filters.length)
    throw new QixError("INVALID_ARGUMENT", "Use --all alone.");
  if (filters.some((value) => !value.trim()))
    throw new QixError("INVALID_ARGUMENT", "Removal filters cannot be blank.");
  const targetName = cronLabel(options.name).scriptName;
  const lines = await readCrontabLines();
  const removed: CronEntry[] = [];
  const toRemove = new Set<number>();

  for (let i = 0; i < lines.length; i++) {
    const entry = parseQixCronLine(lines[i]);
    if (!entry) continue;
    if (!shouldRemoveEntry(entry, targetName, options)) continue;

    toRemove.add(i);
    const headerLine = matchingHeader(lines[i - 1], entry);
    if (headerLine) toRemove.add(i - 1);
    removed.push({ ...entry, headerLine });
  }

  const kept = lines.filter((_, index) => !toRemove.has(index));

  if (!options.dryRun && removed.length > 0) {
    await writeCrontabLines(kept, lines);
  }

  return { removed };
}
