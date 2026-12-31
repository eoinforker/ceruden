import { AGENT_HOOK_CURL_CONFIG_FILE_NAME } from '../../../../shared/agent-hook-listener/transport/endpoint-publication'

// Older curl needs C numeric parsing; keep the parent script's UTF-8 locale unchanged.
export function posixCurlCommand(curlCommand = 'curl'): string {
  return `LC_ALL= LC_NUMERIC=C ${curlCommand}`
}

// Keep token/launchToken values safe inside curl -K double-quoted strings with zero forks on normal IDs.
// Balanced case patterns `(pat)` are required so macOS /bin/sh (bash 3.2) parses them inside $(...).
export function escapeCurlConfigValueLines(
  targetVar: string,
  sourceExpr: string,
  indent: string
): string[] {
  return [
    `${indent}${targetVar}=${sourceExpr}`,
    `${indent}case "$${targetVar}" in (*[!A-Za-z0-9._:/-]*) ${targetVar}=$(printf '%s' "$${targetVar}" | LC_ALL=C tr '\\r\\n' '  ' | LC_ALL=C sed 's/\\\\/\\\\\\\\/g; s/"/\\\\"/g') ;; esac`
  ]
}

export function resolveEndpointCurlConfigLines(indent: string): string[] {
  return [
    `${indent}ceruden_hook_token_cfg=`,
    `${indent}case "\${CERUDEN_AGENT_HOOK_ENDPOINT:-}" in (*/*)`,
    `${indent}  ceruden_hook_token_cfg_cand="\${CERUDEN_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_CURL_CONFIG_FILE_NAME}"`,
    `${indent}  ceruden_hook_token_cfg_line=`,
    // Verify the sibling file matches the active token (handles rollbacks, mixed versions, and PTY-env fallbacks) with zero forks.
    `${indent}  [ ! -r "$ceruden_hook_token_cfg_cand" ] || { IFS= read -r ceruden_hook_token_cfg_line; } 2>/dev/null < "$ceruden_hook_token_cfg_cand"`,
    `${indent}  [ "$ceruden_hook_token_cfg_line" != "header = \\"X-Ceruden-Agent-Hook-Token: $CERUDEN_AGENT_HOOK_TOKEN\\"" ] || ceruden_hook_token_cfg="$ceruden_hook_token_cfg_cand"`,
    `${indent};; esac`
  ]
}

export function resolveCurlFdLine(indent: string): string {
  return `${indent}ceruden_curl_fd=/dev/fd/3; [ -d /dev/fd ] || ceruden_curl_fd=/proc/self/fd/3`
}

export type PosixFormHookPostOptions = {
  pathname: string
  includeLaunchToken?: boolean
  dataUrlencodeFields: readonly string[]
  suffix?: string
  failOnHttpError?: boolean
}

/** Shared POSIX form-urlencoded POST builder that keeps hook/launch tokens off curl's argv. */
export function buildPosixFormHookPostCommand(options: PosixFormHookPostOptions): string[] {
  const curlCommand = posixCurlCommand()
  const url = `"http://127.0.0.1:\${CERUDEN_AGENT_HOOK_PORT}${options.pathname}"`
  const suffix = options.suffix ?? ''
  const curlLines = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    tail = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS${options.failOnHttpError ? ' --fail' : ''} -X POST ${url} \\`,
    `${lineIndent}  --connect-timeout 0.5 --max-time 1.5 \\`,
    `${lineIndent}  --noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}  ${flag} \\`),
    `${lineIndent}  -H "Content-Type: application/x-www-form-urlencoded" \\`,
    ...options.dataUrlencodeFields.map((field) => `${lineIndent}  --data-urlencode "${field}" \\`),
    `${lineIndent}  --data-urlencode "payload@-"${tail}`
  ]

  if (options.includeLaunchToken) {
    return [
      '{',
      ...resolveEndpointCurlConfigLines('  '),
      '  if [ -n "$ceruden_hook_token_cfg" ] && [ -z "${CERUDEN_AGENT_LAUNCH_TOKEN:-}" ]; then',
      ...curlLines(['-K "$ceruden_hook_token_cfg"', '--data-urlencode "launchToken="'], '    '),
      '  else',
      resolveCurlFdLine('    '),
      ...escapeCurlConfigValueLines('ceruden_curl_tok', '"$CERUDEN_AGENT_HOOK_TOKEN"', '    '),
      ...escapeCurlConfigValueLines(
        'ceruden_curl_launch',
        '"${CERUDEN_AGENT_LAUNCH_TOKEN:-}"',
        '    '
      ),
      ...curlLines(
        ['-K "$ceruden_curl_fd"'],
        '    ',
        `printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$ceruden_curl_tok" "$ceruden_curl_launch" | { `,
        '; } 3<&0'
      ),
      '  fi',
      `}${suffix}`
    ]
  }

  return [
    '{',
    ...resolveEndpointCurlConfigLines('  '),
    '  if [ -n "$ceruden_hook_token_cfg" ]; then',
    ...curlLines(['-K "$ceruden_hook_token_cfg"'], '    '),
    '  else',
    resolveCurlFdLine('    '),
    ...escapeCurlConfigValueLines('ceruden_curl_tok', '"$CERUDEN_AGENT_HOOK_TOKEN"', '    '),
    ...curlLines(
      ['-K "$ceruden_curl_fd"'],
      '    ',
      `printf 'header = "X-Ceruden-Agent-Hook-Token: %s"\\n' "$ceruden_curl_tok" | { `,
      '; } 3<&0'
    ),
    '  fi',
    `}${suffix}`
  ]
}
