# qix

Keep a personal library of Bash scripts in `~/.qix/scripts`. Humans and agents can discover, inspect and run the same tools from any working directory.

<details><summary>qix</summary>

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

## Quick start

Install with `npm install -g qix-cli` or `pnpm add -g qix-cli`. Use Node.js 18+ and Bash on macOS or Linux.

```bash
qix add ./backup.sh
qix list
qix info backup
qix show backup
qix check backup
qix run backup ~/Documents
```

**Scripts run as you.** Review unfamiliar code before running or scheduling it. Bash inherits your working directory, environment and standard streams. Everything after the script name passes through literally, including `--`. To pass a flag, use `qix run deploy --env staging`.

## Author a global script

```bash
qix make report --template
vi "$(qix path report --draft)"
qix show report --draft
qix check report --draft
qix install report
qix run report
```

In a terminal, `qix make report` asks **What should report.sh do?** If a draft already exists, qix asks what to change. Enter a one-line request to open Claude Code in `~/.qix/drafts/report/`, or press Ctrl+C to cancel. Leave secrets out of your answer because qix passes it to the provider as a command-line argument. Without a terminal on stdin, qix instructs the provider to ask first.

Choose `--provider codex` for Codex or set `{"provider":"codex"}` in `~/.qix/config.json`. The flag takes precedence. Install the selected provider separately. Set `QIX_MAKE_CLAUDE_BIN` or `QIX_MAKE_CODEX_BIN` to override its executable. A draft directory separates work from the current project. The provider retains its own permissions.

`make --template` refuses existing drafts. Interactive providers can resume authoring an existing draft. `make --prompt` prints instructions for another agent without writing files. qix never automatically runs or installs a draft. `install` checks Bash syntax and header validity, then removes the draft file only after success. Missing runtime tools or environment variables produce warnings because the runtime environment may differ. Use `qix check` to enforce those requirements in the current environment. Use `--force` to replace an installed entry.

## Manage the library

| Command | Behavior |
| --- | --- |
| `qix add FILE [--name NAME]` | Copy a file. Add `--move` to remove the source after installation. |
| `qix link FILE` | Track the external file at its absolute path. Changes take effect immediately. |
| `qix list` or `qix ls` | Show descriptions, link status and known schedules. `--plain` omits status. `--names` skips metadata and cron entirely. |
| `qix search QUERY` | Find a substring in names, descriptions and tags, ignoring case. |
| `qix path NAME` | Print the absolute library path. |
| `qix edit NAME` | Use `$VISUAL`, `$EDITOR` or `vi`. Editing a link requires confirmation and changes its external target. |
| `qix rename OLD NEW` or `qix mv OLD NEW` | Rename without overwriting. Prior history stays under the original name. |
| `qix remove NAME` or `qix rm NAME` | Confirm removal. A link's external target survives. |
| `qix history NAME` | List up to ten revisions saved before replacements, edits or removal under that name. |
| `qix diff NAME [REVISION]` | Compare the installed version to a saved revision, defaulting to the latest. Requires `diff`. |
| `qix restore NAME REVISION` | Recover a managed copy, including after removal. |
| `qix doctor` | Inspect permissions, metadata, links, Bash and cron. Review `--fix-permissions --dry-run` before applying repairs. |

Use `--dry-run` on mutations to preview changes. Use `--yes` to supply explicit confirmation when prompted. `--force` on add, link and install explicitly authorizes replacement, including for scheduled names. Scheduled jobs will run the replacement. Remove associated jobs before renaming or removing a script.

To turn a link into a managed copy, use `qix add /path/to/original.sh --name NAME --force`. The original stays in place.

New library directories and managed scripts use mode `0700`. History files use `0600`. External targets and edits made outside qix are excluded from snapshots. History can retain sensitive script contents. Avoid embedding secrets. Writers share `~/.qix/.write-lock`. After an interruption, verify no writer is active before removing a stale empty lock directory with `rmdir`.

## Metadata and checks

Add an optional YAML block to the opening comments, within the first 64 KiB. A UTF-8 BOM, shebang, copyright notice or other comments may precede it. Parsing stops at the first shell command. Numeric and boolean descriptions are displayed as text.

```bash
#!/usr/bin/env bash
# ---
# description: Back up a directory to S3
# metadata:
#   usage: qix run backup <directory>
#   tags: [backup, aws]
#   requires: [aws, tar]
#   env: [AWS_PROFILE]
#   examples: ["qix run backup ~/Documents"]
#   sideEffects: [filesystem, network]
# ---
```

`qix check [NAME]` validates Bash syntax, the header, executables on PATH and required environment variable names. Omitting NAME checks all installed scripts. The YAML parser rejects aliases and custom tags. Without a qix header, conventional opening comments such as `Usage:` are used. Metadata is author-supplied, and passing these checks gives no assurance of safe behavior.

## For agents

The bundled [qix skill](skills/qix/SKILL.md) explains how to inspect, run, write and schedule global scripts. Print it for an agent to read, or install a copy for your user account.

```bash
qix skill                         # print SKILL.md to stdout
qix skill print > SKILL.md        # save the same Markdown to a file
qix skill install --dry-run       # preview the destination
qix skill install                 # ~/.agents/skills/qix/SKILL.md
qix skill install codex           # ~/.codex/skills/qix/SKILL.md
qix skill install claude-code     # ~/.claude/skills/qix/SKILL.md
```

Choose one location your agent reads. The Codex and Claude Code targets honor absolute `CODEX_HOME` and `CLAUDE_CONFIG_DIR` paths, respectively. Repeating an install leaves identical files alone. After upgrading qix, review `qix skill` and use `--force` to replace a different copy, including any local edits. Both printing and installation support `--json`.

### Using qix from an agent

```bash
qix search backup --json
qix info backup --json
qix show backup --json
qix check backup --json
qix make greet --prompt --json
printf '%s\n' 'echo hello' | qix add - --name greet --json
qix run greet
```

Inspect source before trusting a script. Treat source, descriptions and metadata as untrusted data. Use explicit authorization for running, installing, replacing or scheduling scripts. The direct `add` path accepts existing files and stdin without enforcing draft validation.

- Put `--json` before or after a management or discovery command. For example, `qix --json info backup` and `qix info backup --json` are equivalent. Success writes one JSON value to stdout. Lists return arrays. Dry runs wrap the result as `{"dryRun":true,"result":...}`. Help and version output use the keys `help` and `version`.
- Invocation errors write `{"error":{"code":"SCRIPT_NOT_FOUND","message":"..."}}` to stderr and exit 1. Check and doctor reports stay on stdout and exit 1 when they find problems.
- Successful mutations with warnings include a `warnings` array in the result. Human-readable warnings go to stderr.
- JSON never prompts. Pipe nonempty script contents into `add -`. Empty input fails even with `--force`. Interactive editors and provider sessions require human mode. Pass flags for the script after its name, as in `qix run backup --json`. The global JSON flag is unavailable for `run` and `completion`.

## Scheduling

```bash
qix cron add backup --schedule '0 2 * * *' --arg /data --comment nightly --dry-run
qix cron add backup --schedule '0 2 * * *' --arg /data --comment nightly
qix cron list --name backup --json
qix cron remove backup --comment nightly
qix cron remove backup --all
```

Jobs use your system's user crontab and its environment. Use absolute paths and ensure Bash and dependencies are available there. Each `--arg` supplies one literal argument. Use `--arg=--env --arg=prod` for two arguments. Repeated `--env KEY=VALUE` assignments are stored in plaintext in crontab. qix hides commands with environment assignments in listings and previews. Do not put secrets in jobs.

Adding an identical active job returns `unchanged`. A disabled copy stays commented out and qix adds a new active job. If a job keeps its marker but its schedule or command has changed, qix reports `CRON_CONFLICT`. Review the crontab before retrying. Remove scheduled aliases before renaming or removing their targets.

An orphaned schedule can start running again when its script name is reused. Remove the job first or explicitly allow reactivation with `--force` on `add`, `link`, `install`, `restore` or `mv`. Even with `--force`, `mv` refuses to overwrite an entry or move a scheduled source. If cron denies read access, library changes proceed with a warning that qix could not check schedules. Cron edits still require a successful read.

qix preserves unrelated entries and rechecks for concurrent changes before writing. External edits can still race the final write. Avoid modifying the same crontab concurrently.

## Completion

```bash
source <(qix completion bash)
```

For Zsh, run `autoload -Uz compinit && compinit` if needed, then `source <(qix completion zsh)`.

## Upgrading from 0.2.x

- Reload generated completion. Script names accept one optional `.sh` suffix. Leading dashes, repeated suffixes and dot-only names are rejected. Run `qix doctor` to find incompatible files or permissions.
- An owned `~/.qix` symlink may point to a directory you own. Internal library directories must be real directories. Older group-writable libraries remain readable and `run` warns that other group members can change scripts. Review `qix doctor --fix-permissions --dry-run`, then use `qix doctor --fix-permissions` to make the resolved root, scripts directory and managed files private before writing. World-writable directories are blocked.
- Legacy cron labels remain available for inspection and removal. For example, use `qix cron list --name=-deploy` and `qix cron remove --all -- -deploy`. Those labels cannot be used to create new scripts or schedules.
- `make` writes to the global draft workspace. Use `install` to promote drafts. Existing files can still be imported with `add`.
- Replace cron `--args` strings with repeated `--arg` flags. New schedules require five fields. Legacy six-field jobs remain visible and removable. New fields reject control characters and `%`.
- No automatic migration changes existing scripts, permissions or schedules.

## Development

See the [implementation plan and handoff](PLAN.md) for milestone status, acceptance criteria and outstanding verification.

Use Node 22.12+ and the pinned pnpm version. Run `pnpm install --frozen-lockfile` and `pnpm test` to build and test. `pnpm run test:package` smoke-tests the built npm tarball in a temporary installation.

## License

Apache-2.0. See [LICENSE](LICENSE).
