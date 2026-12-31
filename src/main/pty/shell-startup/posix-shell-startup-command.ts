import { basename, win32 as pathWin32 } from 'node:path'

export const POSIX_SHELL_STARTUP_COMMAND_ENV = 'CERUDEN_POSIX_SHELL_STARTUP_COMMAND'

export function supportsPosixShellStartupCommand(shellPath: string): boolean {
  const shellName = pathWin32.basename(basename(shellPath)).toLowerCase()
  return shellName === 'bash' || shellName === 'zsh' || shellName === 'fish'
}

export function getBashStartupCommandPromptBlock(): string {
  return `if [[ \${${POSIX_SHELL_STARTUP_COMMAND_ENV}+present} == present ]]; then
  __ceruden_remove_startup_command_prompt_hook() {
    local __ceruden_item
    local -a __ceruden_remaining=()
    if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
      for __ceruden_item in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
        [[ "$__ceruden_item" == "__ceruden_run_startup_command" ]] || __ceruden_remaining+=("$__ceruden_item")
      done
      PROMPT_COMMAND=("\${__ceruden_remaining[@]+"\${__ceruden_remaining[@]}"}")
    else
      for __ceruden_item in "\${__ceruden_prompt_command_suffix[@]+"\${__ceruden_prompt_command_suffix[@]}"}"; do
        [[ "$__ceruden_item" == "__ceruden_run_startup_command" ]] || __ceruden_remaining+=("$__ceruden_item")
      done
      __ceruden_prompt_command_suffix=("\${__ceruden_remaining[@]+"\${__ceruden_remaining[@]}"}")
    fi
  }
  __ceruden_run_startup_command() {
    __ceruden_in_startup_command=1
    local __ceruden_command="$${POSIX_SHELL_STARTUP_COMMAND_ENV}" __ceruden_status
    unset ${POSIX_SHELL_STARTUP_COMMAND_ENV}
    __ceruden_remove_startup_command_prompt_hook
    unset -f __ceruden_remove_startup_command_prompt_hook
    builtin history -s "$__ceruden_command" 2>/dev/null || true
    builtin printf '%s\n' "$__ceruden_command"
    __ceruden_in_command=1
    builtin printf "\\033]133;C\\007"
    eval "$__ceruden_command"
    __ceruden_status=$?
    builtin printf "\\033]133;D;%s\\007" "$__ceruden_status"
    unset -f __ceruden_run_startup_command
    # Why last: functrace runs DEBUG before every statement here, and only the flag keeps it from emitting C.
    unset __ceruden_in_command __ceruden_in_startup_command
  }
  __ceruden_append_prompt_command "__ceruden_run_startup_command"
fi`
}
