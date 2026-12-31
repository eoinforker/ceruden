import { ANTIGRAVITY_TUI_CONVERSATION_EVENT } from '../../shared/agent-hook-listener/providers/antigravity/antigravity-event-rules'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../shared/agent-hook-listener/transport/agent-hook-spool'
import { WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME } from '../agent-hooks/installation/commands/windows-native-hook-executable'
import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { buildHookProcessCapture } from '../agent-hooks/installation/scripts/hook-process-capture'
import {
  buildWindowsHookEnvironmentGuardLines,
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

const ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE = 17

// Report idle TUI conversation switches (/resume, /clear) silently so agy leaves title/statusLine untouched.
export function getAntigravityTuiStateScript(
  target: 'local' | 'posix' = 'local',
  windowsRuntimePath = process.execPath
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      'setlocal DisableDelayedExpansion',
      'if "%CERUDEN_PANE_KEY%"=="" exit /b 0',
      `set "CERUDEN_ANTIGRAVITY_EVENT=${ANTIGRAVITY_TUI_CONVERSATION_EVENT}"`,
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      ...buildWindowsHookEnvironmentGuardLines(),
      `if exist "%~dp0${WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME}" (`,
      `  "%~dp0${WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME}" antigravity >nul 2>nul`,
      `  if errorlevel ${ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE} if not errorlevel ${ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE + 1} exit /b 0`,
      '  if not errorlevel 0 exit /b 0',
      ')',
      'set "ELECTRON_RUN_AS_NODE=1"',
      'set "BUN_BE_BUN=1"',
      'set "BUN_OPTIONS="',
      `if not defined CERUDEN_AGENT_HOOK_NODE set "CERUDEN_AGENT_HOOK_NODE=${windowsRuntimePath.replaceAll('%', '%%')}"`,
      'pushd "%~dp0" >nul 2>nul || exit /b 0',
      '"%CERUDEN_AGENT_HOOK_NODE%" "%~dp0antigravity-hook-post.cjs" >nul 2>nul',
      'popd >nul 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    '[ -n "${CERUDEN_PANE_KEY:-}" ] || exit 0',
    'payload=',
    'while IFS= read -r ceruden_line || [ -n "$ceruden_line" ]; do payload="${payload}${ceruden_line}"; [ "${#payload}" -le 65536 ] || exit 0; done',
    'case "$payload" in *\'"agent_state":"idle"\'*|*\'"agent_state": "idle"\'*) ;; *) exit 0 ;; esac',
    'ceruden_conv_id=',
    'case "$payload" in *\'"conversation_id":"\'*) ceruden_conv_id=${payload#*\'"conversation_id":"\'} ; ceruden_conv_id=${ceruden_conv_id%%\'"\'*} ;; *\'"conversation_id": "\'*) ceruden_conv_id=${payload#*\'"conversation_id": "\'} ; ceruden_conv_id=${ceruden_conv_id%%\'"\'*} ;; esac',
    'case "$ceruden_conv_id" in [0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]) ;; *) exit 0 ;; esac',
    '[ -n "$CERUDEN_AGENT_HOOK_ENDPOINT" ] && [ -r "$CERUDEN_AGENT_HOOK_ENDPOINT" ] && . "$CERUDEN_AGENT_HOOK_ENDPOINT" 2>/dev/null || :',
    '[ -n "$CERUDEN_AGENT_HOOK_PORT" ] && [ -n "$CERUDEN_AGENT_HOOK_TOKEN" ] || exit 0',
    'ceruden_stamp_file=',
    'ceruden_stamp_val="${CERUDEN_AGENT_HOOK_PORT}:${CERUDEN_HOOK_AGENT_PID:-}:${ceruden_conv_id}"',
    'if [ -r "${CERUDEN_AGENT_HOOK_ENDPOINT:-}" ]; then',
    '  ceruden_stamp_id=$CERUDEN_PANE_KEY',
    '  while :; do case "$ceruden_stamp_id" in *[/:]*) ceruden_stamp_id="${ceruden_stamp_id%%[/:]*}_${ceruden_stamp_id#*[/:]}" ;; *) break ;; esac; done',
    '  case "$ceruden_stamp_id" in',
    "    ''|*[!A-Za-z0-9._-]*) ;;",
    '    *)',
    `      ceruden_stamp_dir="\${CERUDEN_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}"`,
    '      ceruden_stamp_file="${ceruden_stamp_dir}/agy-conv-${ceruden_stamp_id}"',
    '      ceruden_stamp_prev=',
    '      [ -r "$ceruden_stamp_file" ] && IFS= read -r ceruden_stamp_prev <"$ceruden_stamp_file" 2>/dev/null || :',
    '      [ "$ceruden_stamp_prev" = "$ceruden_stamp_val" ] && exit 0 ;;',
    '  esac',
    'fi',
    ...buildHookProcessCapture(),
    `CERUDEN_ANTIGRAVITY_EVENT=${ANTIGRAVITY_TUI_CONVERSATION_EVENT}`,
    'payload="{\\"conversation_id\\":\\"${ceruden_conv_id}\\",\\"agent_state\\":\\"idle\\"}"',
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/antigravity',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${CERUDEN_PANE_KEY}',
        'tabId=${CERUDEN_TAB_ID}',
        'worktreeId=${CERUDEN_WORKTREE_ID}',
        'env=${CERUDEN_AGENT_HOOK_ENV}',
        'version=${CERUDEN_AGENT_HOOK_VERSION}',
        'hook_event_name=${CERUDEN_ANTIGRAVITY_EVENT}',
        'agentProcess=${ceruden_agent_process}',
        'tmuxPane=${ceruden_tmux_pane}'
      ],
      failOnHttpError: true,
      suffix: ' >/dev/null 2>&1'
    }),
    'if [ "$?" -eq 0 ] && [ -n "$ceruden_stamp_file" ]; then',
    '  [ -d "$ceruden_stamp_dir" ] || mkdir -m 700 "$ceruden_stamp_dir" 2>/dev/null || :',
    '  umask 077',
    '  printf \'%s\\n\' "$ceruden_stamp_val" >"${ceruden_stamp_file}.$$" 2>/dev/null && mv -f "${ceruden_stamp_file}.$$" "$ceruden_stamp_file" 2>/dev/null || rm -f "${ceruden_stamp_file}.$$" 2>/dev/null',
    'fi',
    'exit 0',
    ''
  ].join('\n')
}
