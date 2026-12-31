export const BASH_PROMPT_COMMAND_COMPOSITION_BLOCK = `# Finish bash-preexec's deferred install now; composing PROMPT_COMMAND would strand its install string.
# Not under function tracing: there Ceruden's chained DEBUG trap fires preexec during prompt hooks, pairing the wrong command.
# Not for a multi-element PROMPT_COMMAND before bash 5.1: the install rewrites only element 0, so preexec reports the later elements.
if [[ -n "\${__bp_install_string:-}" && -z "\${__bp_enable_subshells:-}" && ! -o functrace && "\${PROMPT_COMMAND[*]:-}" == *"$__bp_install_string"* ]] &&
  ! shopt -q extdebug &&
  { [[ "\${!PROMPT_COMMAND[*]}" == 0 ]] || (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); }; then
  # Its recursion guards skip the install's precmd run (the first prompt runs it) and keep this rcfile out of preexec.
  __bp_inside_precmd=1 __bp_inside_preexec=1
  eval "$__bp_install_string"
  __bp_preexec_interactive_mode=""
  __bp_inside_precmd=0 __bp_inside_preexec=0
fi
__ceruden_normalize_prompt_command_part() {
  local __ceruden_value="$1" __ceruden_output_name="$2" __ceruden_character __ceruden_chunk
  local __ceruden_value_length=\${#1} __ceruden_suffix_length=0 __ceruden_backslash_length=0
  local __ceruden_output_length __ceruden_scan_start
  while (( __ceruden_value_length - __ceruden_suffix_length >= 1024 )); do
    __ceruden_scan_start=$(( __ceruden_value_length - __ceruden_suffix_length - 1024 ))
    __ceruden_chunk="\${__ceruden_value:__ceruden_scan_start:1024}"
    case "$__ceruden_chunk" in
      *[!$' \\t\\n;']*) break ;;
      *) __ceruden_suffix_length=$(( __ceruden_suffix_length + 1024 )) ;;
    esac
  done
  while (( __ceruden_suffix_length < __ceruden_value_length )); do
    __ceruden_character="\${__ceruden_value: -__ceruden_suffix_length - 1:1}"
    case "$__ceruden_character" in
      ' '|$'\\t'|$'\\n'|';') __ceruden_suffix_length=$(( __ceruden_suffix_length + 1 )) ;;
      *) break ;;
    esac
  done
  __ceruden_output_length=$(( \${#__ceruden_value} - __ceruden_suffix_length ))
  while (( __ceruden_output_length - __ceruden_backslash_length >= 1024 )); do
    __ceruden_scan_start=$(( __ceruden_output_length - __ceruden_backslash_length - 1024 ))
    __ceruden_chunk="\${__ceruden_value:__ceruden_scan_start:1024}"
    case "$__ceruden_chunk" in
      *[!\\\\]*) break ;;
      *) __ceruden_backslash_length=$(( __ceruden_backslash_length + 1024 )) ;;
    esac
  done
  while (( __ceruden_backslash_length < __ceruden_output_length )); do
    __ceruden_character="\${__ceruden_value:__ceruden_output_length - __ceruden_backslash_length - 1:1}"
    [[ "$__ceruden_character" == '\\' ]] || break
    __ceruden_backslash_length=$(( __ceruden_backslash_length + 1 ))
  done
  # Preserve the first separator when an odd backslash run escapes it.
  if (( __ceruden_suffix_length > 0 && __ceruden_backslash_length % 2 == 1 )); then
    __ceruden_suffix_length=$(( __ceruden_suffix_length - 1 ))
    __ceruden_backslash_length=0
  fi
  __ceruden_output_length=$(( \${#__ceruden_value} - __ceruden_suffix_length ))
  __ceruden_value="\${__ceruden_value:0:__ceruden_output_length}"
  # Bash 4.4-5.0 scalar prompt evaluation preserves an odd terminal backslash.
  if (( __ceruden_suffix_length == 0 && ((BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4) || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] == 0)) && __ceruden_backslash_length % 2 == 1 )); then
    __ceruden_value="$__ceruden_value\\\\"
  fi
  printf -v "$__ceruden_output_name" '%s' "$__ceruden_value"
}
__ceruden_restore_prompt_status() {
  return "$1"
}
__ceruden_update_user_debug_trap() {
  local __ceruden_debug_trap_spec="$1" __ceruden_unchanged_debug_trap_spec="$2"
  local __ceruden_debug_trap_command
  [[ "$__ceruden_debug_trap_spec" != "$__ceruden_unchanged_debug_trap_spec" ]] || return 0
  [[ "$__ceruden_debug_trap_spec" != "trap -- '__ceruden_osc133_preexec' DEBUG" ]] || return 0
  if [[ -z "$__ceruden_debug_trap_spec" ]]; then
    __ceruden_user_debug_trap=""
    unset __ceruden_chained_debug_trap
    return 0
  fi
  __ceruden_debug_trap_command="\${__ceruden_debug_trap_spec#trap -- }"
  __ceruden_debug_trap_command="\${__ceruden_debug_trap_command% DEBUG}"
  eval "__ceruden_user_debug_trap=$__ceruden_debug_trap_command"
  unset __ceruden_chained_debug_trap
}
__ceruden_run_user_debug_trap() {
  if [[ -n "\${__ceruden_user_debug_trap:-}" ]]; then
    eval "$__ceruden_user_debug_trap" || true
  fi
}
__ceruden_adopt_outer_debug_trap() {
  local __ceruden_debug_trap_spec="\${__ceruden_outer_debug_trap_spec:-}"
  unset __ceruden_outer_debug_trap_spec
  __ceruden_update_user_debug_trap "$__ceruden_debug_trap_spec" "trap -- '__ceruden_osc133_preexec' DEBUG"
}
__ceruden_run_prompt_command_array() {
  local __ceruden_exit_code="\${__ceruden_prompt_status:-$?}" __ceruden_prompt_part __ceruden_prompt_index __ceruden_user_count
  local __ceruden_suffix_part
  local __ceruden_final_prompt_command
  local __ceruden_in_prompt_dispatch=1 __ceruden_dispatching_user_prompt_command=""
  unset __ceruden_prompt_status
  __ceruden_adopt_outer_debug_trap
  trap '__ceruden_osc133_preexec' DEBUG
  for __ceruden_prompt_part in "\${__ceruden_prompt_command_prefix[@]+"\${__ceruden_prompt_command_prefix[@]}"}"; do
    if (( __ceruden_exit_code == 0 )); then
      eval "$__ceruden_prompt_part"
    else
      __ceruden_restore_prompt_status "$__ceruden_exit_code" || eval "$__ceruden_prompt_part"
    fi
  done
  __ceruden_user_count=0
  for __ceruden_prompt_part in "\${__ceruden_prompt_command_array[@]+"\${__ceruden_prompt_command_array[@]}"}"; do
    __ceruden_user_count=$(( __ceruden_user_count + 1 ))
  done
  for (( __ceruden_prompt_index = 0; __ceruden_prompt_index + 1 < __ceruden_user_count; __ceruden_prompt_index++ )); do
    __ceruden_prompt_part="\${__ceruden_prompt_command_array[__ceruden_prompt_index]}"
    __ceruden_dispatching_user_prompt_command=1
    if (( __ceruden_exit_code == 0 )); then
      eval "$__ceruden_prompt_part"
    else
      __ceruden_restore_prompt_status "$__ceruden_exit_code" || eval "$__ceruden_prompt_part"
    fi
    __ceruden_dispatching_user_prompt_command=""
  done
  if (( __ceruden_user_count > 0 )); then
    __ceruden_prompt_part="\${__ceruden_prompt_command_array[__ceruden_user_count - 1]}"
    # Why: keep the final user hook and Ceruden suffixes in one status-preserving eval.
    __ceruden_final_prompt_command='eval "$__ceruden_prompt_part"'
    for __ceruden_suffix_part in "\${__ceruden_prompt_command_suffix[@]+"\${__ceruden_prompt_command_suffix[@]}"}"; do
      __ceruden_final_prompt_command+=$'\\n'"$__ceruden_suffix_part"
    done
    __ceruden_dispatching_user_prompt_command=1
    if (( __ceruden_exit_code == 0 )); then
      eval "$__ceruden_final_prompt_command"
    else
      __ceruden_restore_prompt_status "$__ceruden_exit_code" || eval "$__ceruden_final_prompt_command"
    fi
    __ceruden_dispatching_user_prompt_command=""
  else
    for __ceruden_prompt_part in "\${__ceruden_prompt_command_suffix[@]+"\${__ceruden_prompt_command_suffix[@]}"}"; do
      if (( __ceruden_exit_code == 0 )); then
        eval "$__ceruden_prompt_part"
      else
        __ceruden_restore_prompt_status "$__ceruden_exit_code" || eval "$__ceruden_prompt_part"
      fi
    done
  fi
  return "$__ceruden_exit_code"
}
__ceruden_finish_legacy_prompt_dispatch() {
  local __ceruden_suffix_part
  if [[ -n "\${__ceruden_in_prompt_command:-}" ]]; then
    for __ceruden_suffix_part in "\${__ceruden_prompt_command_suffix[@]+"\${__ceruden_prompt_command_suffix[@]}"}"; do
      eval "$__ceruden_suffix_part"
    done
  fi
}
__ceruden_normalize_prompt_command() {
  [[ -z "\${__ceruden_prompt_command_normalized:-}" ]] || return 0
  local __ceruden_prompt_part
  local -a __ceruden_normalized=()
  for __ceruden_prompt_part in "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}"; do
    __ceruden_normalize_prompt_command_part "$__ceruden_prompt_part" __ceruden_prompt_part
    [[ -n "$__ceruden_prompt_part" ]] && __ceruden_normalized+=("$__ceruden_prompt_part")
  done
  __ceruden_prompt_command_normalized=1
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("\${__ceruden_normalized[@]+"\${__ceruden_normalized[@]}"}")
  else
    __ceruden_prompt_command_array=("\${__ceruden_normalized[@]+"\${__ceruden_normalized[@]}"}")
    __ceruden_prompt_command_prefix=()
    __ceruden_prompt_command_suffix=()
    unset PROMPT_COMMAND
    # Why: PID scope distinguishes legacy prompt dispatch from ordinary user command text.
    __ceruden_prompt_status_variable="__ceruden_prompt_status_$$"
    __ceruden_prompt_status_capture_command="$__ceruden_prompt_status_variable=\\$?"
    __ceruden_prompt_status_value="\\\${$__ceruden_prompt_status_variable}"
    # Why: a changed DEBUG trap misses the capture command, and bash <= 4.3 reverts traps set in functions.
    PROMPT_COMMAND="$__ceruden_prompt_status_capture_command; __ceruden_in_legacy_prompt_wrapper=1; __ceruden_prompt_status=$__ceruden_prompt_status_value"'; __ceruden_prompt_had_functrace=""; if [[ -o functrace ]]; then __ceruden_prompt_had_functrace=1; set +T; fi; __ceruden_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__ceruden_prompt_had_functrace" ]] || set -T; unset __ceruden_prompt_had_functrace; __ceruden_run_prompt_command_array; __ceruden_finish_legacy_prompt_dispatch; trap __ceruden_osc133_preexec DEBUG; unset __ceruden_in_legacy_prompt_wrapper'
  fi
}
__ceruden_prepend_prompt_command() {
  local command="$1"
  __ceruden_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND=("$command" "\${PROMPT_COMMAND[@]+"\${PROMPT_COMMAND[@]}"}")
  else
    __ceruden_prompt_command_prefix=("$command" "\${__ceruden_prompt_command_prefix[@]+"\${__ceruden_prompt_command_prefix[@]}"}")
  fi
}
__ceruden_append_prompt_command() {
  local command="$1"
  __ceruden_normalize_prompt_command
  if (( BASH_VERSINFO[0] > 5 || (BASH_VERSINFO[0] == 5 && BASH_VERSINFO[1] >= 1) )); then
    PROMPT_COMMAND+=("$command")
  else
    __ceruden_prompt_command_suffix+=("$command")
  fi
}`
