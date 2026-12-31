import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'

/** Extra form lines precede payload@- and must end with ` ^`. */
export function buildWindowsAgentHookPostCommand(
  source: AgentHookSource | { delayedExpansion: AgentHookSource; stdinFile?: string },
  extraFormLines: readonly string[] = []
): string {
  const delayed = typeof source === 'object'
  const delimiter = delayed ? '!' : '%'
  const sourceName = delayed ? source.delayedExpansion : source
  const stdinPrefix = delayed && source.stdinFile ? `<"${source.stdinFile}" ` : ''
  const env = (name: string): string => `${delimiter}${name}${delimiter}`
  const invoke = (authArg: string): string =>
    [
      `  ${stdinPrefix}"${env('SystemRoot')}\\System32\\curl.exe" -sS -X POST "http://127.0.0.1:${env('CERUDEN_AGENT_HOOK_PORT')}/hook/${sourceName}" ^`,
      '    --connect-timeout 0.5 --max-time 1.5 ^',
      '    --noproxy "127.0.0.1" ^',
      '    -H "Content-Type: application/x-www-form-urlencoded" ^',
      `    ${authArg} ^`,
      `    --data-urlencode "paneKey=${env('CERUDEN_PANE_KEY')}" ^`,
      `    --data-urlencode "tabId=${env('CERUDEN_TAB_ID')}" ^`,
      `    --data-urlencode "launchToken=${env('CERUDEN_AGENT_LAUNCH_TOKEN')}" ^`,
      `    --data-urlencode "worktreeId=${env('CERUDEN_WORKTREE_ID')}" ^`,
      `    --data-urlencode "env=${env('CERUDEN_AGENT_HOOK_ENV')}" ^`,
      `    --data-urlencode "version=${env('CERUDEN_AGENT_HOOK_VERSION')}" ^`,
      ...extraFormLines.map((line) => `  ${line}`),
      '    --data-urlencode "payload@-" >nul 2>nul'
    ].join('\r\n')
  // Avoid PowerShell startup; qualify curl to prevent repo-local payload interception.
  return [
    'set "CERUDEN_HOOK_CURL_CFG="',
    `if defined CERUDEN_AGENT_HOOK_CURL_CONFIG if exist "${env('CERUDEN_AGENT_HOOK_CURL_CONFIG')}" set "CERUDEN_HOOK_CURL_CFG=${env('CERUDEN_AGENT_HOOK_CURL_CONFIG')}"`,
    'if defined CERUDEN_HOOK_CURL_CFG (',
    invoke(`-K "${env('CERUDEN_HOOK_CURL_CFG')}"`),
    ') else (',
    invoke(`-H "X-Ceruden-Agent-Hook-Token: ${env('CERUDEN_AGENT_HOOK_TOKEN')}"`),
    ')'
  ].join('\r\n')
}

// curl.exe avoids PowerShell startup and code-page corruption of UTF-8 payloads.
export function buildWindowsAgentHookCurlPostCommand(source: AgentHookSource): string {
  const invoke = (authArg: string): string =>
    [
      '  "%SystemRoot%\\System32\\curl.exe" -sS -X POST',
      `"http://127.0.0.1:%CERUDEN_AGENT_HOOK_PORT%/hook/${source}"`,
      '--connect-timeout 0.5 --max-time 1.5 --noproxy "127.0.0.1"',
      '-H "Content-Type: application/x-www-form-urlencoded"',
      authArg,
      '--data-urlencode "paneKey=%CERUDEN_PANE_KEY%"',
      '--data-urlencode "tabId=%CERUDEN_TAB_ID%"',
      '--data-urlencode "launchToken=%CERUDEN_AGENT_LAUNCH_TOKEN%"',
      '--data-urlencode "worktreeId=%CERUDEN_WORKTREE_ID%"',
      '--data-urlencode "env=%CERUDEN_AGENT_HOOK_ENV%"',
      '--data-urlencode "version=%CERUDEN_AGENT_HOOK_VERSION%"',
      '--data-urlencode "payload@-"',
      '>nul 2>&1'
    ].join(' ')
  return [
    'set "CERUDEN_HOOK_CURL_CFG="',
    'if defined CERUDEN_AGENT_HOOK_CURL_CONFIG if exist "%CERUDEN_AGENT_HOOK_CURL_CONFIG%" set "CERUDEN_HOOK_CURL_CFG=%CERUDEN_AGENT_HOOK_CURL_CONFIG%"',
    'if defined CERUDEN_HOOK_CURL_CFG (',
    invoke('-K "%CERUDEN_HOOK_CURL_CFG%"'),
    ') else (',
    invoke('-H "X-Ceruden-Agent-Hook-Token: %CERUDEN_AGENT_HOOK_TOKEN%"'),
    ')'
  ].join('\r\n')
}
