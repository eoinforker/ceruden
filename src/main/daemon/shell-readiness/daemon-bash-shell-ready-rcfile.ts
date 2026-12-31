import { BASH_CWD_REPORT_BLOCK } from '../../pty/shell-startup/shell-cwd-report'
import { getPosixOmpShellWrapper } from '../../pty/shell-startup/omp-shell-wrapper'
import { CERUDEN_CLI_POSIX_PATH_RESTORE } from '../../../shared/shell/launch/ceruden-cli-shell-path'
import { MANAGED_DATA_ACCOUNT_POSIX_RESTORE } from '../../../shared/shell/launch/agents/managed-data-account-shell'
import { getPosixCodexShellLaunchPreflight } from '../../../shared/shell/launch/agents/codex-shell-function'
import { getPosixClaudeShellFunction } from '../../../shared/shell/launch/agents/claude-shell-function'
import { BASH_PROMPT_COMMAND_COMPOSITION_BLOCK } from '../../pty/shell-startup/bash-prompt-command-composition'
import {
  BASH_FEATURE_CHANNEL_BLOCK,
  SHELL_STARTUP_IDENTITY_MARKER_BLOCK
} from '../../pty/shell-startup/shell-templates'

export function getDaemonBashShellReadyRcfileContent(): string {
  return `# Ceruden daemon bash shell-ready wrapper
${BASH_FEATURE_CHANNEL_BLOCK}
${SHELL_STARTUP_IDENTITY_MARKER_BLOCK}
# Consume the feature channel before profiles so child processes cannot inherit the selection.
__ceruden_ready_marker=""
__ceruden_want_markers=""
__ceruden_has_feature ready && __ceruden_ready_marker=1
__ceruden_has_feature markers && __ceruden_want_markers=1
unset _ceruden_shell_features
unset -f __ceruden_has_feature
# A system bashrc may already run ble.sh; it never exports this state, so exported copies are inherited.
for __ceruden_ble_var in _ble_attached _ble_decode_bind_state; do
  [[ -n "\${!__ceruden_ble_var+set}" ]] || continue
  case "$(declare -p "$__ceruden_ble_var" 2>/dev/null)" in "declare -x"*) unset "$__ceruden_ble_var" ;; esac
done
unset __ceruden_ble_var
[[ -f /etc/profile ]] && source /etc/profile
if [[ -f "$HOME/.bash_profile" ]]; then
  source "$HOME/.bash_profile"
elif [[ -f "$HOME/.bash_login" ]]; then
  source "$HOME/.bash_login"
elif [[ -f "$HOME/.profile" ]]; then
  source "$HOME/.profile"
fi
# Force bracketed paste on older readline so multiline startup prompts remain one literal paste.
[[ $- == *i* ]] && bind 'set enable-bracketed-paste on' 2>/dev/null
__ceruden_restore_agent_teams_path() {
  [[ -n "\${CERUDEN_AGENT_TEAMS_SHIM_DIR:-}" ]] || return 0
  case "$PATH" in
    "\${CERUDEN_AGENT_TEAMS_SHIM_DIR}"|"\${CERUDEN_AGENT_TEAMS_SHIM_DIR}:"*) return 0 ;;
  esac
  export PATH="\${CERUDEN_AGENT_TEAMS_SHIM_DIR}:$PATH"
}
__ceruden_restore_agent_teams_path
${CERUDEN_CLI_POSIX_PATH_RESTORE}
# Restore the managed OpenCode config after user profiles may have replaced it.
[[ -n "\${CERUDEN_OPENCODE_CONFIG_DIR:-}" ]] && export OPENCODE_CONFIG_DIR="\${CERUDEN_OPENCODE_CONFIG_DIR}"
${MANAGED_DATA_ACCOUNT_POSIX_RESTORE}
[[ -n "\${CERUDEN_MIMOCODE_CONFIG_DIR:-}" ]] && export MIMOCODE_CONFIG_DIR="\${CERUDEN_MIMOCODE_CONFIG_DIR}"
${getPosixOmpShellWrapper()}
# Preserve the managed CODEX_HOME after user profiles.
[[ -n "\${CERUDEN_CODEX_HOME:-}" ]] && export CODEX_HOME="\${CERUDEN_CODEX_HOME}"
${getPosixCodexShellLaunchPreflight() + getPosixClaudeShellFunction()}
if [[ -n "$__ceruden_want_markers" || -n "$__ceruden_ready_marker" ]]; then
${BASH_CWD_REPORT_BLOCK}
# OSC 133 C/D clears stale agent status when a CLI exits without a stop hook.
__ceruden_initializing_wrapper=1
__ceruden_osc133_precmd() {
  local exit_code=$?
  __ceruden_in_prompt_command=1
  if [[ -n "\${__ceruden_restore_ready_ps1:-}" ]]; then
    PS1="\${PS1%'\\[\\e]777;ceruden-shell-ready\\a\\]'}"
    unset __ceruden_restore_ready_ps1
  fi
  __ceruden_osc133_cwd_report
  if [[ -n "\${__ceruden_in_command:-}" ]]; then
    printf "\\033]133;D;%s\\007" "$exit_code"
    unset __ceruden_in_command
  fi
  printf "\\033]133;A\\007"
  return "$exit_code"
}
__ceruden_osc133_preexec() {
  if [[ -n "\${__ceruden_prompt_status_capture_command:-}" && "$BASH_COMMAND" == "$__ceruden_prompt_status_capture_command" ]]; then
    unset __ceruden_initial_prompt
    __ceruden_in_legacy_prompt_wrapper=1
    return 0
  fi
  if [[ -n "\${__ceruden_initializing_wrapper:-}\${__ceruden_in_debug_capture:-}\${__ceruden_initial_prompt:-}\${__ceruden_in_prompt_dispatch:-}\${__ceruden_in_legacy_prompt_wrapper:-}\${__ceruden_in_prompt_command:-}" ]]; then
    [[ -z "\${__ceruden_initializing_wrapper:-}\${__ceruden_in_debug_capture:-}" ]] || return 0
    if [[ -n "\${__ceruden_initial_prompt:-}" && "$BASH_COMMAND" == "__ceruden_osc133_precmd" ]]; then
      unset __ceruden_initial_prompt; return 0
    fi
    if [[ -n "\${__ceruden_in_prompt_dispatch:-}" ]]; then
      [[ -n "\${__ceruden_dispatching_user_prompt_command:-}" ]] || return 0
      if [[ "\${FUNCNAME[1]:-}" == "__ceruden_run_prompt_command_array" ]]; then
        case "$BASH_COMMAND" in
          '(( __ceruden_exit_code == 0 ))'|'__ceruden_restore_prompt_status "$__ceruden_exit_code"'|'eval "$__ceruden_prompt_part"'|'eval "$__ceruden_final_prompt_command"'|__ceruden_dispatching_user_prompt_command=*|__ceruden_osc133_precmd|__ceruden_osc133_epilogue) return 0 ;;
        esac
      fi
    elif [[ "\${FUNCNAME[1]:-}" == "__ceruden_run_prompt_command_array" || "$BASH_COMMAND" == "__ceruden_run_prompt_command_array" ]]; then
      return 0
    fi
    [[ -z "\${__ceruden_in_legacy_prompt_wrapper:-}" || -n "\${__ceruden_dispatching_user_prompt_command:-}" ]] || return 0
    if [[ -n "\${__ceruden_in_prompt_command:-}" && "$BASH_COMMAND" == "__ceruden_in_debug_capture=1" ]]; then
      return 0
    fi
  fi
  case "\${FUNCNAME[1]:-}" in
    __ceruden_osc133_*|__ceruden_restore_prompt_status|__bp_*) return 0 ;;
  esac
  case "$BASH_COMMAND" in
    __ceruden_osc133_precmd|__ceruden_osc133_epilogue) return 0 ;;
    # The prefix is only special while bash-preexec prompt hooks run.
    __bp_*) [[ -n "\${__ceruden_in_prompt_command:-}" ]] && return 0 ;;
  esac
  __ceruden_run_user_debug_trap
  # Chain the framework trap captured before each prompt's lifecycle re-arm.
  if [[ -n "\${__ceruden_chained_debug_trap:-}" ]]; then
    eval "$__ceruden_chained_debug_trap" || true
  fi
  [[ -z "\${__ceruden_in_prompt_command:-}" ]] || return 0
  # Emit C once per foreground command, excluding prompt hooks and repeated chained-trap calls.
  [[ -z "\${__ceruden_in_command:-}" ]] || return 0
  # functrace subshells (e.g. PS0 $(...)) inherit this trap but cannot set __ceruden_in_command here.
  (( BASH_SUBSHELL == 0 )) || return 0
  printf "\\033]133;C\\007"
  __ceruden_in_command=1
}
# Adopt the latest user trap before reclaiming lifecycle ownership.
__ceruden_osc133_epilogue() {
  # functrace runs DEBUG inside the adoption helpers; keep the prompt flag set so they cannot emit C.
  __ceruden_adopt_outer_debug_trap
  unset __ceruden_in_prompt_command
  trap '__ceruden_osc133_preexec' DEBUG
  # Readline renders PS1 after entering raw mode; prompt hooks still run in cooked mode.
  if [[ -n "$__ceruden_ready_marker" ]]; then
    # Attached ble.sh (0.3+) discards Bash's own prompt output and owns the TTY, so print directly.
    if [[ -n "\${_ble_attached-}" ]]; then
      # Its first render runs this before the key decoder attaches; wait for a later prompt.
      if [[ "\${_ble_decode_bind_state:-none}" != none ]]; then
        printf "\\033]777;ceruden-shell-ready\\007"
        __ceruden_ready_marker=""
      fi
    else
      PS1="\${PS1-}"'\\[\\e]777;ceruden-shell-ready\\a\\]'
      __ceruden_restore_ready_ps1=1
      __ceruden_ready_marker=""
    fi
  fi
}
${BASH_PROMPT_COMMAND_COMPOSITION_BLOCK}
__ceruden_prepend_prompt_command "__ceruden_osc133_precmd"
__ceruden_append_prompt_command '__ceruden_in_debug_capture=1; __ceruden_prompt_had_functrace=""; if [[ -o functrace ]]; then __ceruden_prompt_had_functrace=1; set +T; fi; __ceruden_outer_debug_trap_spec="$(trap -p DEBUG)"; [[ -z "$__ceruden_prompt_had_functrace" ]] || set -T; unset __ceruden_prompt_had_functrace __ceruden_in_debug_capture'
__ceruden_append_prompt_command "__ceruden_osc133_epilogue"
__ceruden_had_functrace=""
[[ -o functrace ]] && __ceruden_had_functrace=1
set +T
__ceruden_debug_trap_spec="$(trap -p DEBUG)"
[[ -z "$__ceruden_had_functrace" ]] || set -T
if [[ -n "$__ceruden_debug_trap_spec" && "$__ceruden_debug_trap_spec" != "trap -- '__ceruden_osc133_preexec' DEBUG" ]]; then
  __ceruden_debug_trap_command="\${__ceruden_debug_trap_spec#trap -- }"
  __ceruden_debug_trap_command="\${__ceruden_debug_trap_command% DEBUG}"
  eval "__ceruden_user_debug_trap=$__ceruden_debug_trap_command"
fi
unset __ceruden_debug_trap_spec __ceruden_debug_trap_command __ceruden_had_functrace
unset -f __ceruden_normalize_prompt_command_part __ceruden_normalize_prompt_command __ceruden_prepend_prompt_command __ceruden_append_prompt_command
unset __ceruden_prompt_command_normalized
# Arm DEBUG after setup so rcfile commands cannot emit a fake lifecycle before the first prompt.
unset __ceruden_want_markers
__ceruden_initial_prompt=1
trap '__ceruden_osc133_preexec' DEBUG
unset __ceruden_initializing_wrapper
else
unset __ceruden_want_markers
fi
`
}
