#!/usr/bin/env bash
set -euo pipefail

unset npm_config_verify_deps_before_run npm_config__jsr_registry
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
tarball=$(npm pack --silent --pack-destination "$work")
npm install --prefix "$work" --ignore-scripts --no-audit --no-fund "$work/$tarball"
cli="$work/node_modules/.bin/qix"
expected=$(node -p 'require("./package.json").version')
export HOME="$work"
cd "$work"
[[ "$("$cli" --version)" == "$expected" ]]
"$cli" skill > printed.md
"$cli" skill install agents
cmp printed.md "$work/.agents/skills/qix/SKILL.md"
mkdir bin
cat > bin/crontab <<'MOCK'
#!/bin/sh
case "$1" in
  -l) cat "$HOME/jobs" ;;
  -) cat > "$HOME/jobs" ;;
  *) exit 2 ;;
esac
MOCK
chmod 700 bin/crontab
export PATH="$work/bin:$PATH"
printf '# unrelated\n' > jobs
printf '%s\n' 'echo "$1"' | "$cli" add - --name smoke
[[ "$("$cli" run smoke ready)" == ready ]]
"$cli" info smoke --json | node -e 'if(JSON.parse(require("fs").readFileSync(0)).name !== "smoke") process.exit(1)'
"$cli" --json make draft --template | node -e 'if(JSON.parse(require("fs").readFileSync(0)).name !== "draft") process.exit(1)'
"$cli" install draft
"$cli" cron add draft --schedule '0 1 * * *'
"$cli" cron remove draft --all
[[ "$(cat jobs)" == '# unrelated' ]]
"$cli" rm draft --yes
"$cli" restore draft "$("$cli" history draft)" --yes
"$cli" check draft
"$cli" completion bash | bash -n
if command -v zsh >/dev/null; then "$cli" completion zsh | zsh -n; fi
