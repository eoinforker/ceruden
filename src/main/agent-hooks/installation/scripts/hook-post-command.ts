import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'
import { CERUDEN_HOOK_RAW_JSON_TRANSPORT } from '../../../../shared/agent-hook-listener/configuration/agent-hook-types'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../../../shared/agent-hook-listener/transport/agent-hook-spool'
import {
  escapeCurlConfigValueLines,
  posixCurlCommand,
  resolveCurlFdLine,
  resolveEndpointCurlConfigLines
} from './posix-hook-curl-config'

export { buildPosixFormHookPostCommand } from './posix-hook-curl-config'

const PACK_HOOK_METADATA = `printf '%s\\037%s\\037%s\\037%s\\037%s\\037%s' "$CERUDEN_PANE_KEY" "$CERUDEN_TAB_ID" "$CERUDEN_AGENT_LAUNCH_TOKEN" "$CERUDEN_WORKTREE_ID" "$CERUDEN_AGENT_HOOK_ENV" "$CERUDEN_AGENT_HOOK_VERSION" | base64 | tr -d '\\n'`

/** Defines the pane's file in the endpoint's metadata cache: `ceruden_hook_cache_file` names it,
 *  `ceruden_hook_cache_read` reads its two lines (packed header, agent process) and `ceruden_hook_cache_write`
 *  replaces it; and `ceruden_hook_pack_metadata`, which reuses the packed header and sibling `.curl` config
 *  while every input matches. */
export function buildPosixHookMetadataCacheLines(): string[] {
  return [
    'ceruden_hook_cache_file() {',
    '  ceruden_hook_cache_path=',
    // A stale variable must not create state for an absent Ceruden installation.
    '  [ -r "${CERUDEN_AGENT_HOOK_ENDPOINT:-}" ] || return 1',
    '  ceruden_hook_cache_id=$CERUDEN_PANE_KEY',
    // Name it like the spool file, which may sit on a Windows drive under WSL.
    '  while :; do case "$ceruden_hook_cache_id" in *[/:]*) ceruden_hook_cache_id="${ceruden_hook_cache_id%%[/:]*}_${ceruden_hook_cache_id#*[/:]}" ;; *) break ;; esac; done',
    `  ceruden_hook_cache_path="\${CERUDEN_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}/pane-$ceruden_hook_cache_id"`,
    '}',
    // Older scripts read only the first line, and rewrite the file without the second.
    'ceruden_hook_cache_read() {',
    '  ceruden_hook_cache_line= ceruden_hook_cache_agent=',
    '  [ -r "$ceruden_hook_cache_path" ] || return 0',
    '  { IFS= read -r ceruden_hook_cache_line; IFS= read -r ceruden_hook_cache_agent; } 2>/dev/null < "$ceruden_hook_cache_path"',
    '}',
    'ceruden_hook_cache_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 0',
    '  umask 077',
    // Rename so a concurrent event never reads half a line; a failed write must not leave the old lines.
    // `true`, not `:`: a failed redirect on a special builtin exits a POSIX shell.
    `  printf '%s\\n' "$2" \${3:+"$3"} 2>/dev/null > "$1.$$" && mv -f "$1.$$" "$1" 2>/dev/null || { true 2>/dev/null > "$1"; [ ! -e "$1.$$" ] || rm -f "$1.$$" 2>/dev/null; }`,
    '}',
    'ceruden_hook_meta_curl_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 1',
    '  umask 077',
    // Keep packed metadata (which embeds launchToken) in an owner-only curl config off argv.
    `  printf 'header = "X-Ceruden-Agent-Hook-Meta: %s"\\n' "$2" 2>/dev/null > "$1.curl.$$" && mv -f "$1.curl.$$" "$1.curl" 2>/dev/null || { rm -f "$1.curl" "$1.curl.$$" 2>/dev/null; return 1; }`,
    '}',
    'ceruden_hook_pack_metadata() {',
    // Length prefixes keep different inputs from forming the same key.
    '  ceruden_hook_meta_key="${#CERUDEN_PANE_KEY}:$CERUDEN_PANE_KEY ${#CERUDEN_TAB_ID}:$CERUDEN_TAB_ID ${#CERUDEN_AGENT_LAUNCH_TOKEN}:$CERUDEN_AGENT_LAUNCH_TOKEN ${#CERUDEN_WORKTREE_ID}:$CERUDEN_WORKTREE_ID ${#CERUDEN_AGENT_HOOK_ENV}:$CERUDEN_AGENT_HOOK_ENV ${#CERUDEN_AGENT_HOOK_VERSION}:$CERUDEN_AGENT_HOOK_VERSION"',
    '  ceruden_hook_meta_file= ceruden_hook_meta_curl= ceruden_hook_cache_agent=',
    '  if ceruden_hook_cache_file; then',
    '    ceruden_hook_meta_file=$ceruden_hook_cache_path',
    '    ceruden_hook_cache_read',
    '    ceruden_hook_metadata=${ceruden_hook_cache_line%% *}',
    '    if [ -n "$ceruden_hook_metadata" ] && [ "${ceruden_hook_cache_line#* }" = "$ceruden_hook_meta_key" ]; then',
    '      ceruden_hook_meta_curl_line=',
    '      [ ! -r "$ceruden_hook_meta_file.curl" ] || { IFS= read -r ceruden_hook_meta_curl_line; } 2>/dev/null < "$ceruden_hook_meta_file.curl"',
    '      if [ "$ceruden_hook_meta_curl_line" = "header = \\"X-Ceruden-Agent-Hook-Meta: $ceruden_hook_metadata\\"" ] || ceruden_hook_meta_curl_write "$ceruden_hook_meta_file" "$ceruden_hook_metadata"; then',
    '        ceruden_hook_meta_curl="$ceruden_hook_meta_file.curl"',
    '      fi',
    '      return 0',
    '    fi',
    '  fi',
    `  ceruden_hook_metadata=$(${PACK_HOOK_METADATA}) && [ -n "$ceruden_hook_metadata" ] || return 1`,
    '  if [ -n "$ceruden_hook_meta_file" ]; then',
    // Write .curl before the cache key so a concurrent hit on the new key never observes an older .curl.
    '    if ceruden_hook_meta_curl_write "$ceruden_hook_meta_file" "$ceruden_hook_metadata"; then',
    '      ceruden_hook_meta_curl="$ceruden_hook_meta_file.curl"',
    '    fi',
    '    ceruden_hook_cache_write "$ceruden_hook_meta_file" "$ceruden_hook_metadata $ceruden_hook_meta_key" "$ceruden_hook_cache_agent"',
    '  fi',
    '  return 0',
    '}'
  ]
}

type PosixAgentHookPostOptions = {
  curlCommand?: string
  indent?: string
  decisionHeaderVar?: string
  /** Take the header from `buildPosixHookMetadataCacheLines` instead of packing it every event. */
  cachedMetadata?: boolean
  /** Convert -K config paths via wslpath when curlCommand may resolve to Windows curl.exe under WSL. */
  windowsCurlFallback?: boolean
}

export function buildPosixAgentHookPostCommand(
  source: AgentHookSource,
  options: PosixAgentHookPostOptions = {}
): string[] {
  const rawCurlCommand = options.curlCommand ?? 'curl'
  const curlCommand = posixCurlCommand(rawCurlCommand)
  const indent = options.indent ?? '  '
  // Only Claude's and Codex's scripts capture this; the host checks the attachment before trusting it.
  const tmux = source === 'claude' || source === 'codex'
  // Names the decision format the script prints; absent, Ceruden never waits on plugins.
  const decisionLine = options.decisionHeaderVar
    ? `-H "X-Ceruden-Hook-Decision: \${${options.decisionHeaderVar}:-}" \\`
    : null
  const url = `"http://127.0.0.1:\${CERUDEN_AGENT_HOOK_PORT}/hook/${source}"`
  const packMetadata = options.cachedMetadata
    ? ['  ceruden_hook_pack_metadata && {']
    : [
        `  ceruden_hook_metadata=$(${PACK_HOOK_METADATA}) &&`,
        '  [ -n "$ceruden_hook_metadata" ] && {'
      ]

  const rawJsonInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/json" \\`,
    `${lineIndent}${indent}-H "X-Ceruden-Agent-Hook-Meta-Encoding: base64" \\`,
    `${lineIndent}${indent}-H "X-Ceruden-Agent-Process: \${ceruden_agent_process:-}" \\`,
    ...(tmux ? [`${lineIndent}${indent}-H "X-Ceruden-Tmux-Pane: \${ceruden_tmux_pane:-}" \\`] : []),
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-binary @-${suffix}`
  ]

  const formInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/x-www-form-urlencoded" \\`,
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-urlencode "paneKey=\${CERUDEN_PANE_KEY}" \\`,
    `${lineIndent}${indent}--data-urlencode "tabId=\${CERUDEN_TAB_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "worktreeId=\${CERUDEN_WORKTREE_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "env=\${CERUDEN_AGENT_HOOK_ENV}" \\`,
    `${lineIndent}${indent}--data-urlencode "version=\${CERUDEN_AGENT_HOOK_VERSION}" \\`,
    `${lineIndent}${indent}--data-urlencode "agentProcess=\${ceruden_agent_process:-}" \\`,
    ...(tmux
      ? [`${lineIndent}${indent}--data-urlencode "tmuxPane=\${ceruden_tmux_pane:-}" \\`]
      : []),
    `${lineIndent}${indent}--data-urlencode "payload@-"${suffix}`
  ]

  const rawJsonWindowsBranch = options.windowsCurlFallback
    ? [
        `    case ${rawCurlCommand} in`,
        '      (*.exe)',
        '        ceruden_win_tok_cfg= ceruden_win_meta_cfg= ceruden_win_tmp_cfg=',
        '        [ -z "$ceruden_hook_token_cfg" ] || ceruden_win_tok_cfg=$(wslpath -w "$ceruden_hook_token_cfg" 2>/dev/null || true)',
        '        [ -z "${ceruden_hook_meta_curl:-}" ] || [ ! -r "$ceruden_hook_meta_curl" ] || ceruden_win_meta_cfg=$(wslpath -w "$ceruden_hook_meta_curl" 2>/dev/null || true)',
        '        if [ -n "$ceruden_win_tok_cfg" ] && [ -n "$ceruden_win_meta_cfg" ]; then',
        ...rawJsonInvoke(['-K "$ceruden_win_tok_cfg"', '-K "$ceruden_win_meta_cfg"'], '          '),
        '        else',
        ...escapeCurlConfigValueLines(
          'ceruden_curl_tok',
          '"$CERUDEN_AGENT_HOOK_TOKEN"',
          '          '
        ),
        '          umask 077',
        '          ceruden_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.ceruden-hook-curl.XXXXXX" 2>/dev/null) &&',
        `          printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\nheader = "X-Ceruden-Agent-Hook-Meta: %s"\\n' "$ceruden_curl_tok" "$ceruden_hook_metadata" > "$ceruden_win_tmp_cfg" 2>/dev/null &&`,
        '          ceruden_win_tmp_path=$(wslpath -w "$ceruden_win_tmp_cfg" 2>/dev/null) &&',
        ...rawJsonInvoke(['-K "$ceruden_win_tmp_path"'], '          '),
        '          ceruden_win_rc=$?',
        '          [ -z "$ceruden_win_tmp_cfg" ] || rm -f "$ceruden_win_tmp_cfg" 2>/dev/null || :',
        '          (exit "$ceruden_win_rc")',
        '        fi',
        '        ;;',
        '      (*)'
      ]
    : []

  const rawJsonPosixIndent = options.windowsCurlFallback ? '        ' : '    '
  const rawJsonPosixBody = options.cachedMetadata
    ? [
        `${rawJsonPosixIndent}if [ -n "$ceruden_hook_token_cfg" ] && [ -n "\${ceruden_hook_meta_curl:-}" ] && [ -r "$ceruden_hook_meta_curl" ]; then`,
        ...rawJsonInvoke(
          ['-K "$ceruden_hook_token_cfg"', '-K "$ceruden_hook_meta_curl"'],
          `${rawJsonPosixIndent}  `
        ),
        `${rawJsonPosixIndent}else`,
        resolveCurlFdLine(`${rawJsonPosixIndent}  `),
        ...escapeCurlConfigValueLines(
          'ceruden_curl_tok',
          '"$CERUDEN_AGENT_HOOK_TOKEN"',
          `${rawJsonPosixIndent}  `
        ),
        ...rawJsonInvoke(
          ['-K "$ceruden_curl_fd"'],
          `${rawJsonPosixIndent}  `,
          `printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\nheader = "X-Ceruden-Agent-Hook-Meta: %s"\\n' "$ceruden_curl_tok" "$ceruden_hook_metadata" | { `,
          '; } 3<&0'
        ),
        `${rawJsonPosixIndent}fi`
      ]
    : [
        resolveCurlFdLine(rawJsonPosixIndent),
        ...escapeCurlConfigValueLines(
          'ceruden_curl_tok',
          '"$CERUDEN_AGENT_HOOK_TOKEN"',
          rawJsonPosixIndent
        ),
        ...rawJsonInvoke(
          ['-K "$ceruden_curl_fd"'],
          rawJsonPosixIndent,
          `printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\nheader = "X-Ceruden-Agent-Hook-Meta: %s"\\n' "$ceruden_curl_tok" "$ceruden_hook_metadata" | { `,
          '; } 3<&0'
        )
      ]

  const formWindowsBranch = options.windowsCurlFallback
    ? [
        `  case ${rawCurlCommand} in`,
        '    (*.exe)',
        ...escapeCurlConfigValueLines('ceruden_curl_tok', '"$CERUDEN_AGENT_HOOK_TOKEN"', '      '),
        ...escapeCurlConfigValueLines(
          'ceruden_curl_launch',
          '"${CERUDEN_AGENT_LAUNCH_TOKEN:-}"',
          '      '
        ),
        '      umask 077',
        '      ceruden_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.ceruden-hook-curl.XXXXXX" 2>/dev/null) &&',
        `      printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$ceruden_curl_tok" "$ceruden_curl_launch" > "$ceruden_win_tmp_cfg" 2>/dev/null &&`,
        '      ceruden_win_tmp_path=$(wslpath -w "$ceruden_win_tmp_cfg" 2>/dev/null) &&',
        ...formInvoke(['-K "$ceruden_win_tmp_path"'], '      '),
        '      ceruden_win_rc=$?',
        '      [ -z "$ceruden_win_tmp_cfg" ] || rm -f "$ceruden_win_tmp_cfg" 2>/dev/null || :',
        '      (exit "$ceruden_win_rc")',
        '      ;;',
        '    (*)'
      ]
    : []

  const formPosixIndent = options.windowsCurlFallback ? '      ' : '  '
  const formPosixBody = [
    resolveCurlFdLine(formPosixIndent),
    ...escapeCurlConfigValueLines(
      'ceruden_curl_tok',
      '"$CERUDEN_AGENT_HOOK_TOKEN"',
      formPosixIndent
    ),
    ...escapeCurlConfigValueLines(
      'ceruden_curl_launch',
      '"${CERUDEN_AGENT_LAUNCH_TOKEN:-}"',
      formPosixIndent
    ),
    ...formInvoke(
      ['-K "$ceruden_curl_fd"'],
      formPosixIndent,
      `printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$ceruden_curl_tok" "$ceruden_curl_launch" | { `,
      '; } 3<&0'
    )
  ]

  return [
    `if [ "\${CERUDEN_AGENT_HOOK_TRANSPORT:-}" = "${CERUDEN_HOOK_RAW_JSON_TRANSPORT}" ] && command -v base64 >/dev/null 2>&1 && command -v tr >/dev/null 2>&1; then`,
    ...packMetadata,
    ...(options.cachedMetadata || options.windowsCurlFallback
      ? resolveEndpointCurlConfigLines('    ')
      : []),
    ...rawJsonWindowsBranch,
    ...rawJsonPosixBody,
    ...(options.windowsCurlFallback ? ['        ;;', '    esac'] : []),
    '  }',
    'else',
    ...formWindowsBranch,
    ...formPosixBody,
    ...(options.windowsCurlFallback ? ['      ;;', '  esac'] : []),
    'fi'
  ]
}
