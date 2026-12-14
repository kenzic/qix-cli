# qix

**Save a Bash script once. Run it by name from any directory.**

qix keeps your scripts in `~/.qix/scripts`. You and your coding agents can search the same library, read the source, and run scripts without remembering file paths.

## Quick start

You’ll need Bash and Node.js 18 or later on macOS or Linux.

```bash
npm install -g qix-cli
# Or use pnpm add -g qix-cli
```

In an empty directory, create a greeting and add it to your library.

```bash
cat > hello.sh <<'EOF'
echo "Hello, $1!"
EOF

qix add ./hello.sh
qix run hello Ada
```

You should see **`Hello, Ada!`**. Try `qix run hello "Grace Hopper"` from another directory. It still works because `qix add` copied the script into your library.

Use `qix list` to see your scripts and `qix --help` to explore the commands.

> **Scripts run with your permissions.** Read unfamiliar scripts with `qix show NAME` before running or scheduling them. `qix check NAME` catches mistakes but can’t determine whether a script is safe.

## Working with scripts

<details>
<summary><strong>Copy, move, or link an existing script</strong></summary>

Choose one way to add your file.

| If you want to… | Use | What happens to the original |
| --- | --- | --- |
| Keep a separate copy in qix | `qix add ./backup.sh` | Stays where it is. Later changes won’t affect the copy. |
| Keep the only copy in qix | `qix add ./backup.sh --move` | Removed after the copy succeeds. |
| Keep editing the original | `qix link ./backup.sh` | Stays where it is. Changes take effect immediately. |

By default, `backup.sh` becomes `backup`. Pick a different name with `--name`, or pipe a script into qix using `-` and a name.

```bash
qix add ./backup.sh --name nightly-backup
printf '%s\n' 'echo "Ready"' | qix add - --name ready
```

To turn a link into a managed copy, use `qix add ./backup.sh --name backup --force` with the original file. The original stays in place.

**Before replacing a script**, check `qix cron list --name backup`. Using `--force` with `add`, `link`, or `install` replaces the installed entry, and scheduled jobs will run the new version.

</details>

<details>
<summary><strong>Write a script with Claude Code, Codex, or a template</strong></summary>

`qix make` starts a draft. `qix install` puts the reviewed draft in your library. You decide when to run it.

**1. Start a draft**

Pick one command. Install your chosen AI provider separately if you use one.

| Start with | Command |
| --- | --- |
| Claude Code (default) | `qix make report` |
| Codex | `qix make report --provider codex` |
| A Bash template you edit yourself | `qix make report --template` |
| Instructions for another agent | `qix make report --prompt` |

With `qix make report`, qix asks for a one-line request in your terminal before it opens the provider.

```text
What should report.sh do? Count the files in the current directory and print the total.
```

If a draft already exists, qix asks what to change. Press Ctrl+C to cancel. Keep secrets out of the answer because qix passes it as a command-line argument. Without a terminal on stdin, qix tells the provider to ask first.

- **With an agent**, the provider opens in `~/.qix/drafts/report/` and keeps its usual permissions.
- **With a template**, open the file printed by `qix path report --draft` in your editor. For example, run `vi "$(qix path report --draft)"`. A template won’t overwrite an existing draft.
- **With `--prompt`**, qix prints instructions without creating any files.

**2. Read and check the draft**

```bash
qix show report --draft
qix check report --draft
```

**3. Install it when you’re happy with the code**

```bash
qix install report && qix run report
```

Installation checks Bash syntax and the header. Missing tools or environment variables produce warnings at install time and failures during `check`. A successful install removes the draft file. A failed validation leaves the draft and any installed copy intact.

**Set your preferred provider**

The `--provider` flag overrides `~/.qix/config.json` for one session. For example, use `qix make report --provider claude-code` to select Claude Code even if your config sets Codex as the default.

To make Codex the default, put this in `~/.qix/config.json`.

```json
{"provider":"codex"}
```

Use `QIX_MAKE_CLAUDE_BIN` or `QIX_MAKE_CODEX_BIN` to point to a specific executable.

</details>

<details>
<summary><strong>Find, inspect, and run scripts with arguments</strong></summary>

| Command | What you get |
| --- | --- |
| `qix list` or `qix ls` | Scripts, descriptions, link status, and known schedules |
| `qix list --plain` | Names and descriptions only |
| `qix list --names` | Names only, without reading metadata or cron |
| `qix search hello` | Matches in names, descriptions, and tags, ignoring case |
| `qix info hello` | Usage, path, and other declared metadata |
| `qix show hello` | The script’s source code |
| `qix path hello` | The absolute path to the library entry |
| `qix check hello` | Syntax, header, and dependency checks without running the script |

**Passing arguments**

```bash
qix run hello "Grace Hopper"
qix run deploy --env staging
```

Quotes keep `Grace Hopper` together as one argument. In the second example, `deploy` receives two arguments, `--env` and `staging`. Everything after the script name goes to the script, including `--` and `--json`.

The script inherits your current directory, environment, and standard streams. qix returns the script’s exit status.

</details>

<details>
<summary><strong>Edit, rename, or remove a script</strong></summary>

| Task | Command |
| --- | --- |
| Edit the installed script | `qix edit hello` |
| Preview a rename | `qix rename hello greet --dry-run` |
| Rename it | `qix rename hello greet` or `qix mv hello greet` |
| Remove it | `qix remove greet` or `qix rm greet` |

`edit` opens `$VISUAL`, `$EDITOR`, or `vi`, in that order. Editing a link asks for confirmation and changes the external file. Removing a link leaves the external file alone.

Use `--dry-run` to preview a change and `--yes` to accept a confirmation. Remove associated cron jobs before renaming or removing a scheduled script. A rename never overwrites another entry.

</details>

<details>
<summary><strong>Undo a change or recover a deleted script</strong></summary>

qix saves up to ten revisions per name before managed edits, replacements, and removals.

```bash
qix history hello
qix diff hello
```

History lists the newest revision first. `diff` compares it with the installed script. To compare an older revision, use `qix diff hello REVISION` with an ID from the list. This requires the `diff` utility.

To undo an edit or recover a deleted script, replace `REVISION` with the ID you want.

```bash
qix restore hello REVISION --dry-run
qix restore hello REVISION
```

After a rename, look up earlier revisions under the old name. qix doesn’t record changes made outside qix or snapshot linked targets. History contains the script’s source, so keep secrets out of scripts.

</details>

## Automation and agents

<details>
<summary><strong>Schedule a script with cron</strong></summary>

Suppose you have a trusted `backup` script that accepts a directory. Preview a job that runs it on `/data` every day at 2 a.m.

```bash
qix cron add backup --schedule '0 2 * * *' --arg /data --comment nightly --dry-run
```

If the preview looks right, add the job and verify it.

```bash
qix cron add backup --schedule '0 2 * * *' --arg /data --comment nightly
qix cron list --name backup
```

Use `qix cron remove backup --comment nightly` to remove that job, or `qix cron remove backup --all` to remove every qix job for the script.

**How jobs run**

- Jobs use your user crontab. Use absolute paths and make sure Bash and the script’s dependencies are available in cron’s environment.
- Use five schedule fields in order — minute, hour, day of month, month, and day of week.
- Supply one `--arg` per literal argument. For example, `--arg=--env --arg=prod` passes `--env prod`.
- Each `--env KEY=VALUE` assignment is stored in plaintext. qix hides the command in previews and listings when assignments are present. Keep secrets out of jobs.

**If a schedule already exists**

An identical active job returns `unchanged`. A disabled copy stays commented out and qix adds a new active job. If the schedule or command changed but its qix marker remains, inspect the crontab before retrying a `CRON_CONFLICT`.

Reusing a missing script’s name can reactivate a job. Remove that job first, or explicitly allow reactivation with `--force` on `add`, `link`, `install`, `restore`, or `mv`. Remove jobs on linked aliases before moving or removing their targets.

If cron denies read access, qix warns you during library changes and blocks cron edits. qix preserves unrelated entries and rechecks the crontab before writing. Avoid editing the same crontab concurrently.

</details>

<details>
<summary><strong>Install the qix skill for your coding agent</strong></summary>

The bundled [qix skill](skills/qix/SKILL.md) teaches an agent how to find, inspect, write, run, and schedule scripts. Read it with `qix skill` or save a copy with `qix skill print > SKILL.md`.

Choose **one** location your agent reads. Add `--dry-run` to preview the destination.

| Command | Default destination |
| --- | --- |
| `qix skill install` | `~/.agents/skills/qix/SKILL.md` |
| `qix skill install codex` | `~/.codex/skills/qix/SKILL.md` |
| `qix skill install claude-code` | `~/.claude/skills/qix/SKILL.md` |

Codex and Claude Code honor absolute `CODEX_HOME` and `CLAUDE_CONFIG_DIR` paths, respectively. Reinstalling an identical skill leaves it alone. Review local edits before using `--force` to replace a different copy.

</details>

<details>
<summary><strong>Use JSON output and handle errors</strong></summary>

```bash
qix search hello --json
qix info hello --json
qix show hello --json
qix check hello --json
qix make report --prompt --json
qix remove hello --dry-run --json
```

You can put `--json` before or after a discovery or management command. For example, `qix --json info hello` and `qix info hello --json` are equivalent. Both `skill print` and `skill install` support JSON.

| Result | Where to read it |
| --- | --- |
| Success | One JSON value on stdout. Lists are arrays. Help and version use `help` and `version` keys. |
| Preview | `{"dryRun":true,"result":...}` on stdout |
| Successful change with warnings | A `warnings` array in the result. In human mode, warnings go to stderr. |
| Invocation error | `{"error":{"code":"SCRIPT_NOT_FOUND","message":"..."}}` on stderr, exit 1 |
| Problems found by `check` or `doctor` | Report on stdout, exit 1 |

JSON mode never prompts. Use `--yes` for required confirmations. Editors and interactive provider sessions require human mode. The global `--json` flag is unavailable for `run` and `completion`. In `qix run hello --json`, the script receives `--json`.

Treat source, output, and metadata as untrusted. Get authorization before running, installing, replacing, or scheduling scripts. Direct `add` skips draft validation. For `add -`, pipe nonempty contents and specify `--name`. Empty input fails even with `--force`.

</details>

## Setup and reference

<details>
<summary><strong>Enable tab completion in Bash or Zsh</strong></summary>

Run the command for your shell, or add it to your shell’s startup file.

**Bash** (`~/.bashrc`)

```bash
source <(qix completion bash)
```

**Zsh** (`~/.zshrc`)

If completion is not initialized yet, run `autoload -Uz compinit && compinit` first.

```zsh
source <(qix completion zsh)
```

</details>

<details>
<summary><strong>Add descriptions, tags, usage, and dependencies</strong></summary>

Add an optional YAML header in Bash comments. For example, the greeting from the quick start can describe itself.

```bash
#!/usr/bin/env bash
# ---
# description: Greet someone by name
# metadata:
#   usage: qix run hello NAME
#   tags: [greeting, example]
#   requires: []
#   env: []
#   examples: ["qix run hello Ada"]
#   sideEffects: []
# ---
echo "Hello, $1!"
```

After saving the header with `qix edit hello`, try `qix search greeting` and `qix info hello`.

Use `requires` for executable names, `env` for required environment variable names, and `sideEffects` to describe changes the script makes. For example, a backup script might declare `requires: [aws, tar]`, `env: [AWS_PROFILE]`, and `sideEffects: [filesystem, network]`. `qix check` verifies declared tools on `PATH` and checks that required variables have values.

The header must fit in the first 64 KiB of opening comments. A UTF-8 BOM, shebang, copyright notice, or other comments may precede it. Parsing stops at the first shell command. qix rejects YAML aliases and custom tags, displays numeric and boolean descriptions as text, and falls back to comments such as `Usage:` when there’s no header.

</details>

<details>
<summary><strong>Troubleshoot your library and repair permissions</strong></summary>

| Symptom | What to try |
| --- | --- |
| A script fails | Run `qix check NAME` for one script or `qix check` for all installed scripts. |
| A link is broken or a job points to a missing script | Run `qix doctor` to inspect links, metadata, permissions, Bash, and cron. |
| qix reports a permissions problem | Preview `qix doctor --fix-permissions --dry-run`. If the paths look right, run `qix doctor --fix-permissions`. |
| The library stays busy after an interruption | First verify that no qix writer is active. Only then use `rmdir ~/.qix/.write-lock` to remove a stale, empty lock directory. |

New library directories and managed scripts use mode `0700`. Revisions under `~/.qix/history` use `0600`. Permission repair leaves external link targets alone.

</details>

<details>
<summary><strong>Upgrade from 0.2.x</strong></summary>

qix leaves existing scripts, permissions, and schedules in place. Reload shell completion and run `qix doctor` to find compatibility issues.

- **Names** may have one optional `.sh` suffix. Leading dashes, repeated suffixes, and names made only of dots are rejected.
- **Drafts** now live under `~/.qix/drafts/`. Use `qix install NAME` to promote a draft or `qix add FILE` to import a file.
- **Directories** inside the library must be real directories. An owned `~/.qix` symlink may point to a directory you own. Older group-writable libraries remain readable with a warning on `run`. Repair their permissions before writing. World-writable directories are blocked.
- **Schedules** now use repeated `--arg` flags in place of `--args`. New schedules require five fields. Legacy six-field jobs remain visible and removable. New job fields reject control characters and `%`.
- **Legacy labels** can still be listed and removed. For a name beginning with a dash, use `qix cron list --name=-deploy` and `qix cron remove --all -- -deploy`. These labels can’t be used for new scripts or jobs.

</details>

<details>
<summary><strong>Build from source and test unreleased commands</strong></summary>

This README describes the code in this checkout. If a command is missing from your installed version, try the local build. Use Node.js 22.12 or later and the pnpm version pinned in [package.json](package.json).

```bash
pnpm install --frozen-lockfile
pnpm run build
node dist/cli.js --help
```

Replace `qix` in any example with `node dist/cli.js` from the repository root. To verify changes, run the test suite first, then smoke-test the resulting npm package.

```bash
pnpm test
pnpm run test:package
```

Use temporary homes and mock executables for tests. See the [implementation plan](PLAN.md) for milestones and remaining verification work.

</details>

<details>
<summary>qix terminal art</summary>

```
                                                   ░░░
                              ░                 ▒▒▒▓▓▓▒░
                              ░░░    ░▒▒▒░░▒▒▒▒▒▒░▓▓▒▒▒
                             ░▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░▒▓▓▒▒░
                            ░▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▓▓▓▒░░░░░░░░░░░░
                           ░▒▒▒▒▒▒▒░░░░░░░░░▒▒▒▒▒▒▒▒▒░░░░▒▒▒▒▒▒▒▒▒▒▒▒▒░
                         ░░▒▒▒▒▒▒░░░░▒██▓░░░░░▒▒▒▒▒▒░░░░░░░░▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░
                        ░▒▒▒▒▒▒▒▒░░▒███▓▓█▓░░░▒▒▒▒▓▒▒▒░░░░░▒▒▒░▒▒▒▒░░░▒▒▒▒▒▒▒▒░
                       ░▒▒▒▒▒▒▒▒░░░▒▓█████▓░░░░░░░    ░░░░░░░░░░▒░▒░░░░░░▒░▒▒▒▒▒▒░
                      ▒▒▒▒▒▒▒▒▒░░░░░░░▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░▒░░░░░░░░░▒░▒▒▒▒▒▒▒░
                 ░░  ░▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▒░
                    ▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
                  ░░▒▒▒▒▒▒▒▒▓▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒░░░░░░░░░░░░░░░░░░░░░▒░░
                   ░▒▒▒▒▒▒▒▓▓▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▒░░░░░░░░░░░░░░░░░░░░░░▒░░
                  ░░▒▒▒▒▓▓▒▓▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▒▒▒░░▒░░░░░░░░░░░░░░░░░░░░░░░▒▒▒░
                   ░░▒▒▓▓▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ ░░░░░░░░░░▒░░░░░
                     ░░▒▒▒▒▒▒░░░░░░░░░░░░░▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░ ░░     ░░ ░░░░░▒▒░░░░
                       ░░░▒░░░▒░░░░░░░▒░░░░▒░░░░░░░░░░░░░░░░░░░░░░░░    ░ ░       ░░░░░░░▒░▒▒
                          ░░░▒▒▒▒▒░▒░▒░▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░ ░   ░  ░       ░░░░░░░▒▒▒
                            ░░▒▒▒▒▒▒▒▒▒▒░▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░  ░░    ░░  ░  ░░░░░▒▒▒▒
                              ░▒▒▒▒▒▒▒▒▒▒▒▒░▒▒▒░░░░░░░░░░░░░░░░░░░░░ ░░  ░░    ░░   ░░░░▒▒▒▒▒
                               ░░▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░ ░░     ░░░░░░▒▒▒▒▒▒
                                ░▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░ ░░░     ░░░░▒▒▒▒▒▒
                                ░▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ ░░░░░░░▒▒▒▒▒▒
                                ░▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▒▒▒▒
                                 ░▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░▒▒▒▒
                                 ░▒▓▓▓▓▓▓▓▒▒▒▒░░░░░░░░░░░░░░░░▒░░░▒▒▒▒░░░░░░░░░░░░░░░░░░░░░░▒
                                 ░▒▓▓▓▓▒▒░ ░░░░░░░░░░░░▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░░░░░░
                                ░▒▓▓█▒░▒▒▒▒░░░░░░░░▒▒▒▒▒▒▒▒▓▒▒▒▒▒▒▓▒▓▓▓▒▒▒▒▒▒░░▒▒░░░░░░░░░░░░
                           ░▒▒▒▓▓▓███▓▓▓▒░░░░░░░▒▒▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
                         ░░░░▒▒▒▒▒▒▒▒▒▒▒░▒▒░░░▒▒▒▒▓▓▓▓▓▓▒▒▒▒▒▒▒▒▒░░░░░░░░░░░░░░░▒▓▓▒▒▒░▒░░░░░
                                 ░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
```

</details>

[Apache-2.0 license](LICENSE)
