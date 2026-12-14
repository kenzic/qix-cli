# qix implementation plan

qix manages one personal Bash library per user. A human or agent should be able to discover a capability, inspect its source, draft an improvement, install it explicitly and recover an earlier version from any directory.

## Start here

All four phases are implemented. Release numbering is deferred. No release has been published as part of this work.

Start with `git status --short` and `git log -1 --oneline`. Check for `src/cli/commands/library.ts`, `src/diagnostics.ts`, `test/library.test.ts` and `.github/workflows/ci.yml`. A checkout of the base commit `af27356` alone lacks the changes. If the implementation is present, **start at the open verification checklist**. If it is absent, obtain the working changes or implement the milestones in order.

Use the [README](README.md) for CLI examples, metadata format, JSON behavior and migration notes. Keep scripts as individual files under `~/.qix`. Project discovery, a daemon, a database, a registry and sandboxing are outside this plan. Running a script grants it the caller's privileges.

## Implementation milestones

### Phase 1 — Protect the library and crontab

- [x] Centralize name normalization and filesystem checks in `src/names.ts`, `src/paths.ts` and `src/script-store.ts`. Accept one optional `.sh` suffix. Reject ambiguous names, nonregular targets, self-overwrites and moves of symlinks. Use mode `0700` for new directories and managed scripts. Leave external targets untouched.
- [x] Serialize qix writers. Stage and validate replacements in the destination directory, publish atomically and remove move sources only after success. Never overwrite an existing entry without explicit authorization.
- [x] Read at most 64 KiB of opening comments per script with bounded concurrency. Parse data-only YAML and retain shell documentation fallback. Escape terminal controls. Complete from validated names without reading descriptions.
- [x] In `src/cron-store.ts`, validate five cron fields for new jobs. Replace raw `--args` with repeated literal `--arg` values. Reject control characters, percent signs and embedded markers. Redact environment assignments, preserve unrelated lines and recheck the crontab before writing. Keep legacy six-field jobs removable.

**Acceptance.** A failed replacement preserves the previous script and move source. Concurrent creates have one winner. Completion never expands metadata. Invalid schedules cause no crontab write. Adding and removing a job preserves unrelated entries.

### Phase 2 — Complete everyday management

- [x] Register `show`, `path`, `edit`, `remove`/`rm`, `rename`/`mv`, `search`, `check` and `doctor` in the CLI. Support search by name, description and tag. Surface broken links and scheduled status.
- [x] Block removal and rename of scheduled scripts. Unlink only the library reference. Stage managed edits, detect competing edits and preserve unsaved work on conflicts.
- [x] Check Bash syntax without executing script bodies, validate declared dependencies and report library problems. Make permission repair explicit. Generate Bash and Zsh command suggestions from the registered commands.

**Acceptance.** A linked file survives removal with unchanged permissions. Checks identify missing dependencies and malformed headers. Inspection and dry runs leave library contents unchanged.

### Phase 3 — Support unattended agents

- [x] Share output and confirmation behavior through `src/cli/output.ts` and `src/cli.ts`. Support JSON discovery and management, structured errors, dry runs and explicit confirmation. Preserve `list --json` as an array and add `list --names`.
- [x] Accept `qix add - --name NAME`. Expose usage, tags, requirements, environment names, examples and side effects. Treat metadata as untrusted declarations.
- [x] Preserve `run` arguments, streams and exit status, including literal `--` and `--json`. Keep interactive editors and provider sessions separate from JSON workflows.

**Acceptance.** JSON mode never prompts. Invocation errors produce a machine-readable error on stderr. Diagnostic reports remain readable on stdout even if checks fail. A script receives all arguments following its name unchanged.

### Phase 4 — Author and recover global scripts

- [x] Use `~/.qix/drafts/NAME/NAME.sh` for authoring. Offer Claude Code, Codex, `--template` and `--prompt`. Resolve the provider from the CLI flag, then global config, then Claude Code.
- [x] Support `show`, `path` and `check` with `--draft`. Validate staged contents during `install`. Never automatically execute or promote a generated script.
- [x] Keep ten private revisions per name under `~/.qix/history`. Implement `history`, `diff` and `restore`. Exclude linked targets. Renaming leaves earlier history under the old name.

**Acceptance.** Authoring leaves the caller's project untouched. Failed validation preserves both the draft and the installed version. Restoring after removal recovers the recorded contents.

## PR #2 review

The numbered items below correspond to the review of `e85e654`. Regression coverage lives in `test/review.test.ts` and uses temporary homes, a separate foreground process group and mock executables.

- [x] **1** Let the foreground child handle terminal interrupts once. Forward parent-only termination and hangup signals.
- [x] **2, 6, 10** Find YAML after leading comments and a UTF-8 BOM, preserve scalar descriptions and stop scanning at the first command.
- [x] **3** Enforce syntax and metadata validity on install. Warn about unavailable runtime requirements and keep `check` strict.
- [x] **4, 7** Validate owned symlink targets for the library root. Allow reads from legacy group-writable libraries, require repair before writing and skip orphan diagnoses after incomplete inspection.
- [x] **5** Allow library changes with warnings when cron access is denied. Keep cron writes blocked after failed reads.
- [x] **8** List, diagnose and remove legacy cron labels without using them as script paths.
- [x] **9** Allow a managed copy to replace its own link while preserving the external source and rejecting destructive aliases.
- [x] **11** Require explicit authorization before reviving an orphan schedule on add, link, install, rename or restore.

### Follow-up on `a6e8e5f`

- [x] **1** Treat `# ---` on the first line after an optional BOM and shebang as an explicit header. Later dividers in opening comments fall back to shell documentation unless they enclose a valid YAML mapping. Both decorative divider examples pass `info`, `list` and `check`.
- [x] **2** Remove the cron argument rewrite. Use `qix cron remove --all -- -deploy` and put options before `--`. A misplaced trailing `--all` fails without modifying the crontab.
- [x] **3** Report a symlinked `~/.qix/scripts` once in `doctor`. The directory remains blocked pending a decision on support.
- [x] On macOS with Node 22.20.0, `pnpm test` passed all 95 tests and `pnpm run test:package` passed afterward.

### Follow-up on `1394d21`

- [x] Added 14 CLI tests covering all eight requested scenarios before editing the parser. On `1394d21`, 11 tests failed across cases 1–3, 5, 6 and 8. The valid header and both decorative divider examples passed.
- [x] Skip blank and whitespace-only lines after the optional BOM and shebang. A first nonblank `# ---` starts an explicit header. Malformed headers fail `info`, `check` and `install` with `INVALID_METADATA`, and failed installation preserves the draft. A preceding title comment still allows decorative dividers.
- [x] On macOS with Node 22.20.0, `pnpm test` passed all 109 tests, followed by a successful `pnpm run test:package`.

### Agent skill

- [x] Bundle `skills/qix/SKILL.md` with the CLI. Support printing, previewing and installing it for the current user in the shared, Codex or Claude Code skills directory. Preserve local changes unless explicitly replaced with `--force`.
- [x] On macOS with Node 22.20.0, `pnpm test` passed all 114 tests. Then `pnpm run test:package` confirmed that the installed npm package prints and installs identical Markdown in a temporary home. The skill validator and Bash and Zsh completion checks also passed.

## Open verification and release checklist

- [x] Rendered the README as GitHub Flavored Markdown and checked its collapsed sections, tables, code blocks and local links. Ran the quick start and examples for drafts, history, scheduling, JSON, skills and completion in a temporary home with a mock crontab.
- [x] Release candidate 0.5.0 on macOS with Node 22.20.0: `pnpm install --frozen-lockfile`, `pnpm test` (119 tests), `pnpm run test:package`, `pnpm audit` and `git diff --check` passed. `pnpm pack` produced a tarball holding only `dist`, `README.md`, `LICENSE` and `skills/qix/SKILL.md`, and the packaged CLI reports `0.5.0`.
- [x] Verified grouped top-level help across `qix`, `qix help`, `qix --help` and JSON output, including command aliases and examples. All 119 tests passed, followed by `pnpm run test:package`.
- [x] Interactive `make` asks for the script's purpose or the requested change before launching a provider. Verified the terminal handoff with mock providers, blank input, cancellation and a draft appearing during the prompt. All 118 tests passed on macOS with Node 22.20.0, followed by `pnpm run test:package`.
- [x] At `b6da989` on macOS with Node 22.20.0, `pnpm test` passed all 109 tests and `pnpm run test:package` passed afterward. Exercised every CLI command and alias in a temporary home with simple Bash scripts and mock editor, provider and crontab executables. Verified argument and stream forwarding, exit status, draft validation, recovery after removal, permission repair and Bash and Zsh completions. Ran the generated job command in a shell and confirmed that removing the jobs restored the mock crontab byte for byte.
- [x] The original 91 tests passed at `a6e8e5f` on macOS under Node 22.20.0, 24.23.0 and 26.15.0. The suites use temporary homes and mock crontab and provider executables. Run the Node versions sequentially on a shared machine to avoid contention between subprocess-heavy tests.
- [x] The installed npm tarball passed the Node 22 smoke test covering argument forwarding, JSON inspection, draft creation and installation, mock schedules, removal, restore, checks and shell completion syntax. The dependency audit reported no known vulnerabilities.

Run these commands from the repository root with the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm test
pnpm run test:package
pnpm audit
git diff --check
```

- [ ] Verify the GitHub Actions matrix on Ubuntu and macOS with Node 22, 24 and 26. Record the run and any platform-specific failures here.
- [ ] Verify both real provider CLIs in a disposable account with a harmless draft. Confirm the draft location, review the result and check that no file was installed or executed automatically.
- [ ] In a disposable account with cron available, compare the crontab before and after adding, listing and removing a harmless job. Verify literal arguments, redaction and preservation of unrelated lines. Keep the user's live crontab untouched.
- [x] Review the implementation across phases. Regression tests cover changed files during validation and backup, scheduled aliases, cron job drift and blank selectors. qix serializes its own writers. External writers can still race filesystem operations or crontab installation after the final checks. See the README for interrupted writer recovery.
- [ ] Before a release, include all new files, choose the release version, document breaking changes and rerun the checks against the release candidate. Publishing is a separate release action.
