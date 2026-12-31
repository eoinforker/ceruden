import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { CERUDEN_AGENT_HOOKS_DISABLED_ENV } from '../../shared/agent-hook-listener/transport/agent-hook-suppression-env'
import { buildPosixScrubSafeEnvRestoreLines } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { buildWindowsAgentHookPostCommand } from '../agent-hooks/installation/commands/windows-agent-hook-post-command'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildPosixHookPayloadCapture,
  buildPosixHookSpoolLines,
  buildWindowsHookEnvironmentGuardLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

export type CommandCodeManagedScriptTarget = 'local' | 'posix'

export function buildCommandCodeManagedScript(
  target: CommandCodeManagedScriptTarget = 'local'
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      'setlocal DisableDelayedExpansion',
      `if "%${CERUDEN_AGENT_HOOKS_DISABLED_ENV}%"=="1" exit /b 0`,
      // The pane may still carry a port and token from before Ceruden restarted.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      'if "%CERUDEN_AGENT_HOOK_TOKEN%"=="" if not "%CERUDEN_AGENT_HOOK_PORT%"=="" call :sourceEndpointByPort',
      ...buildWindowsHookEnvironmentGuardLines(),
      buildWindowsAgentHookPostCommand('command-code'),
      'exit /b 0',
      ':sourceEndpointByPort',
      'if not defined APPDATA exit /b 0',
      // CALL reparses arguments, so pass paths through variables and read the port without a child cmd.
      'set "CERUDEN_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\ceruden-dev\\agent-hooks"',
      'call :scanEndpointDir',
      // Per-worktree profiles live one level down; FOR /R needs a literal root.
      'if not defined CERUDEN_AGENT_HOOK_TOKEN if exist "%APPDATA%\\ceruden-dev-wt" for /d %%D in ("%APPDATA%\\ceruden-dev-wt\\*") do (',
      '  set "CERUDEN_COMMAND_CODE_ENDPOINT_DIR=%%~fD\\agent-hooks"',
      '  call :scanEndpointDir',
      ')',
      'set "CERUDEN_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\ceruden\\agent-hooks"',
      'call :scanEndpointDir',
      'exit /b 0',
      ':scanEndpointDir',
      'if defined CERUDEN_AGENT_HOOK_TOKEN exit /b 0',
      'if exist "%CERUDEN_COMMAND_CODE_ENDPOINT_DIR%" for /r "%CERUDEN_COMMAND_CODE_ENDPOINT_DIR%" %%F in (endpoint.cmd) do if exist "%%~fF" (',
      '  set "CERUDEN_COMMAND_CODE_ENDPOINT_FILE=%%~fF"',
      // A candidate can be locked or disappear between enumeration and FOR /F.
      '  call :maybeSourceEndpoint 2>nul',
      ')',
      'exit /b 0',
      ':maybeSourceEndpoint',
      'if defined CERUDEN_AGENT_HOOK_TOKEN exit /b 0',
      'for /f "usebackq tokens=1,* delims==" %%K in ("%CERUDEN_COMMAND_CODE_ENDPOINT_FILE%") do if "%%K"=="set CERUDEN_AGENT_HOOK_PORT" if "%%L"=="%CERUDEN_AGENT_HOOK_PORT%" call "%%CERUDEN_COMMAND_CODE_ENDPOINT_FILE%%" 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    // Command Code strips TOKEN-named variables from hook env; pane identity survives.
    ...buildPosixScrubSafeEnvRestoreLines(),
    ...buildPosixHookPayloadCapture(),
    `if [ "\${${CERUDEN_AGENT_HOOKS_DISABLED_ENV}:-}" = 1 ]; then exit 0; fi`,
    ...buildPosixHookSpoolLines('command-code'),
    '__ceruden_read_ancestor_var() {',
    '  __ceruden_name="$1"',
    '  __ceruden_pid="${PPID:-}"',
    '  while [ -n "$__ceruden_pid" ] && [ "$__ceruden_pid" != "0" ] && [ "$__ceruden_pid" != "1" ]; do',
    '    __ceruden_env=""',
    '    if [ -r "/proc/$__ceruden_pid/environ" ]; then',
    '      __ceruden_env=$(tr "\\000" "\\n" < "/proc/$__ceruden_pid/environ" 2>/dev/null)',
    '    fi',
    '    if [ -z "$__ceruden_env" ]; then',
    '      __ceruden_env=$(ps eww -p "$__ceruden_pid" -o command= 2>/dev/null | tr " " "\\n")',
    '    fi',
    // A scrubbed hook may recover identity, but must never cross a background launch.
    `    if printf '%s\\n' "$__ceruden_env" | grep -qx '${CERUDEN_AGENT_HOOKS_DISABLED_ENV}=1'; then return 1; fi`,
    '    __ceruden_value=$(printf "%s\\n" "$__ceruden_env" | sed -n "s/^${__ceruden_name}=//p" | head -n 1)',
    '    if [ -n "$__ceruden_value" ]; then',
    '      printf "%s\\n" "$__ceruden_value"',
    '      return 0',
    '    fi',
    '    __ceruden_pid=$(ps -o ppid= -p "$__ceruden_pid" 2>/dev/null | tr -d " ")',
    '  done',
    '  return 1',
    '}',
    '__ceruden_fill_token_from_ancestor() {',
    '  __ceruden_value=$(__ceruden_read_ancestor_var CERUDEN_AGENT_HOOK_TOKEN) || return 0',
    '  [ -n "$__ceruden_value" ] && export "CERUDEN_AGENT_HOOK_TOKEN=$__ceruden_value"',
    '}',
    '__ceruden_endpoint_value() {',
    '  __ceruden_endpoint_name="$1"',
    '  __ceruden_endpoint_path="$2"',
    '  sed -n "s/^${__ceruden_endpoint_name}=//p" "$__ceruden_endpoint_path" 2>/dev/null | head -n 1',
    '}',
    '__ceruden_fill_from_endpoint_file() {',
    '  __ceruden_endpoint_path="$1"',
    '  [ -r "$__ceruden_endpoint_path" ] || return 0',
    '  __ceruden_endpoint_port=$(__ceruden_endpoint_value CERUDEN_AGENT_HOOK_PORT "$__ceruden_endpoint_path")',
    '  if [ -n "${CERUDEN_AGENT_HOOK_PORT:-}" ] && [ -n "$__ceruden_endpoint_port" ] && [ "$__ceruden_endpoint_port" != "$CERUDEN_AGENT_HOOK_PORT" ]; then',
    '    if [ "$__ceruden_endpoint_path" = "${CERUDEN_AGENT_HOOK_ENDPOINT:-}" ]; then CERUDEN_AGENT_HOOK_ENDPOINT=; fi',
    '    return 0',
    '  fi',
    '  for __ceruden_endpoint_name in CERUDEN_AGENT_HOOK_PORT CERUDEN_AGENT_HOOK_TOKEN CERUDEN_AGENT_HOOK_ENV CERUDEN_AGENT_HOOK_VERSION; do',
    '    eval "__ceruden_current=\\${$__ceruden_endpoint_name:-}"',
    '    [ -z "$__ceruden_current" ] || continue',
    '    __ceruden_endpoint_value=$(__ceruden_endpoint_value "$__ceruden_endpoint_name" "$__ceruden_endpoint_path")',
    '    [ -n "$__ceruden_endpoint_value" ] && export "$__ceruden_endpoint_name=$__ceruden_endpoint_value"',
    '  done',
    '}',
    'if [ -n "$CERUDEN_AGENT_HOOK_ENDPOINT" ] && [ -r "$CERUDEN_AGENT_HOOK_ENDPOINT" ]; then',
    '  __ceruden_fill_from_endpoint_file "$CERUDEN_AGENT_HOOK_ENDPOINT"',
    'fi',
    '# Recover stripped token metadata by matching the preserved loopback port.',
    'if [ -z "$CERUDEN_AGENT_HOOK_TOKEN" ] && [ -n "$CERUDEN_AGENT_HOOK_PORT" ]; then',
    '  for endpoint in \\',
    '    "$HOME/Library/Application Support/ceruden-dev/agent-hooks"/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/ceruden-dev/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/ceruden-dev/agent-hooks"/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/ceruden-dev/agent-hooks/endpoint.env" \\',
    '    "$HOME/Library/Application Support/ceruden-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/ceruden-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/ceruden/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/ceruden/agent-hooks/endpoint.env"; do',
    '    [ -r "$endpoint" ] || continue',
    '    endpoint_port=$(sed -n "s/^CERUDEN_AGENT_HOOK_PORT=//p" "$endpoint" | head -n 1)',
    '    if [ "$endpoint_port" = "$CERUDEN_AGENT_HOOK_PORT" ]; then',
    '      __ceruden_fill_from_endpoint_file "$endpoint"',
    '      CERUDEN_AGENT_HOOK_ENDPOINT="$endpoint"',
    '      break',
    '    fi',
    '  done',
    'fi',
    // Last resort for hosts without an endpoint file: read only the token from the parent TUI.
    'if [ -z "$CERUDEN_AGENT_HOOK_TOKEN" ] && [ -n "$CERUDEN_PANE_KEY" ] && [ -n "$CERUDEN_AGENT_HOOK_PORT" ]; then',
    '  CERUDEN_AGENT_HOOK_ENDPOINT=',
    '  __ceruden_fill_token_from_ancestor',
    'fi',
    'if [ -z "$CERUDEN_AGENT_HOOK_PORT" ] || [ -z "$CERUDEN_AGENT_HOOK_TOKEN" ] || [ -z "$CERUDEN_PANE_KEY" ]; then',
    '  spool_hook_event',
    '  exit 0',
    'fi',
    // Bound stalled posts and keep payloads and tokens off curl argv.
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/command-code',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${CERUDEN_PANE_KEY}',
        'tabId=${CERUDEN_TAB_ID}',
        'worktreeId=${CERUDEN_WORKTREE_ID}',
        'env=${CERUDEN_AGENT_HOOK_ENV}',
        'version=${CERUDEN_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || spool_hook_event'
    }),
    'exit 0',
    ''
  ].join('\n')
}
