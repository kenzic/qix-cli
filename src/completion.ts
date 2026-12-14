export function completion(
  shell: string,
  commands: string,
  cron: string,
  installed: string,
) {
  if (shell === "zsh")
    return `#compdef qix
_qix_completion() {
  local -a names
  local cmd="$words[2]" sub="$words[3]" opt="$words[4]"
  if (( CURRENT == 2 )); then compadd -- ${commands}
  elif [[ $cmd == skill && CURRENT -eq 3 ]]; then compadd -- print install
  elif [[ $cmd == skill && $sub == install && CURRENT -eq 4 ]]; then compadd -- agents codex claude-code
  elif [[ $words[2] == cron && CURRENT -eq 3 ]]; then compadd -- ${cron}
  elif [[ $words[2] == (add|link) && CURRENT -eq 3 ]]; then _files
  elif [[ $words[2] == completion ]]; then compadd -- bash zsh
  elif [[ $words[2] == help ]]; then compadd -- ${commands}
  elif [[ $words[2] == cron && $words[3] == list && CURRENT -eq 4 ]]; then compadd -- --name --json
  elif [[ ( $cmd == cron && $sub == (add|remove) && CURRENT -eq 4 ) ||
          ( $cmd == cron && $sub == list && $opt == --name && CURRENT -eq 5 ) ||
          ( " ${installed} " == *" $words[2] "* && CURRENT -eq 3 ) ]]; then
    names=("\${(@f)$(qix list --names 2>/dev/null)}")
    compadd -- "\${names[@]}"
  fi
}
compdef _qix_completion qix`;
  if (shell !== "bash") throw new Error("Supported shells are bash and zsh.");
  return `_qix_completion() {
  local cur="\${COMP_WORDS[COMP_CWORD]}" cmd="\${COMP_WORDS[1]}" name
  local sub="\${COMP_WORDS[2]-}" opt="\${COMP_WORDS[3]-}"
  COMPREPLY=()
  if [[ $COMP_CWORD == 1 || ( $cmd == help && $COMP_CWORD == 2 ) ]]; then
    COMPREPLY=( $(compgen -W "${commands}" -- "$cur") )
  elif [[ $cmd == skill && $COMP_CWORD == 2 ]]; then
    COMPREPLY=( $(compgen -W 'print install' -- "$cur") )
  elif [[ $cmd == skill && $sub == install && $COMP_CWORD == 3 ]]; then
    COMPREPLY=( $(compgen -W 'agents codex claude-code' -- "$cur") )
  elif [[ $cmd == cron && $COMP_CWORD == 2 ]]; then
    COMPREPLY=( $(compgen -W "${cron}" -- "$cur") )
  elif [[ ( $cmd == add || $cmd == link ) && $COMP_CWORD == 2 ]]; then
    while IFS= read -r name; do COMPREPLY+=("$name"); done < <(compgen -f -- "$cur")
  elif [[ $cmd == completion ]]; then
    COMPREPLY=( $(compgen -W 'bash zsh' -- "$cur") )
  elif [[ $cmd == cron && $sub == list && $COMP_CWORD == 3 ]]; then
    COMPREPLY=( $(compgen -W '--name --json' -- "$cur") )
  elif [[ ( " ${installed} " == *" $cmd "* && $COMP_CWORD == 2 ) ||
          ( $cmd == cron && ( $sub == add || $sub == remove ) && $COMP_CWORD == 3 ) ||
          ( $cmd == cron && $sub == list && $opt == --name && $COMP_CWORD == 4 ) ]]; then
    while IFS= read -r name; do
      [[ $name == "$cur"* ]] && COMPREPLY+=("$name")
    done < <(qix list --names 2>/dev/null)
  fi
  return 0
}
complete -F _qix_completion qix`;
}
