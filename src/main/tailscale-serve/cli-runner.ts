// Adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.

import { access, constants, stat } from 'node:fs/promises'
import { posix, win32 } from 'node:path'
import { runProcess } from '@ceruden/process-host'
import { joinPrefix } from '../security-hygiene/token-prefix'

export const TAILSCALE_STATUS_TIMEOUT_MS = 3_500
export const TAILSCALE_SERVE_TIMEOUT_MS = 10_000
const MAX_CLI_OUTPUT_BYTES = 2 * 1024 * 1024

export type TailscaleRunner = typeof runProcess

export type TailscaleStderrDiagnostic =
  | 'no-existing-handler'
  | 'not-logged-in'
  | 'not-running'
  | 'permission-denied'
  | 'unsupported-target'
  | 'unknown'

export type TailscaleErrorKind =
  | 'spawn'
  | 'timeout'
  | 'exit'
  | 'parse'
  | 'https-disabled'
  | 'conflict'
  | 'invalid-input'

export type TailscaleError = {
  readonly kind: TailscaleErrorKind
  readonly message: string
  readonly exitCode?: number | null
  readonly diagnostic?: TailscaleStderrDiagnostic
  readonly stderr?: string
}

export type TailscaleResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: TailscaleError }

export type TailscaleCommandOptions = {
  readonly binary?: string
  readonly platform?: NodeJS.Platform
  readonly timeoutMs?: number
  readonly run?: TailscaleRunner
}

export type TailscaleBinaryOptions = {
  readonly platform?: NodeJS.Platform
  readonly env?: NodeJS.ProcessEnv
  readonly checkExecutable?: (filePath: string) => Promise<boolean>
}

const AUTH_KEY_RE = new RegExp(String.raw`${joinPrefix('ts', 'key-')}[A-Za-z0-9_-]+`, 'gi')
const NODE_KEY_RE = new RegExp(
  String.raw`(?<![A-Za-z0-9])(?:${joinPrefix('node', 'key')}|${joinPrefix('priv', 'key')}|${joinPrefix('m', 'key')}|${joinPrefix('disco', 'key')}):[A-Za-z0-9+/=_-]+`,
  'gi'
)
const QUOTED_HEADER_RE =
  /(["']?(?:(?:proxy-)?authorization|(?:set-)?cookie|x-api-key)["']?\s*:\s*)(?:"(?:\\.|[^\\"\r\n])*"?|'(?:\\.|[^\\'\r\n])*'?)/gi
const AUTH_HEADER_RE = /\b((?:(?:proxy-)?authorization|x-api-key)\s*:\s*)[^\r\n]+/gi
const COOKIE_HEADER_RE = /\b((?:set-)?cookie\s*:\s*)[^\r\n]+/gi
const BEARER_RE = /\b(bearer)\s+[A-Za-z0-9._~+/=-]+/gi
const AUTH_FLAG_RE =
  /(?<![A-Za-z0-9_-])(--?auth-?key)(?:=|\s+)(?:"(?:\\.|[^\\"\r\n])*"?|'(?:\\.|[^\\'\r\n])*'?|[^\s"'`]+)/gi
const URL_RE = /\b(?:https?(?:\+insecure)?|wss?):\/\/[^\s"'`<>]+/gi
const SECRET_KEY_NAME =
  '[A-Za-z0-9_-]{0,64}(?:api[-_]?key|auth[-_]?key|access[-_]?key|secret[-_]?key|private[-_]?key|token|secret|password|passwd|cookie)'
const SECRET_KV_RE = new RegExp(
  String.raw`("${SECRET_KEY_NAME}"|'${SECRET_KEY_NAME}'|(?<![A-Za-z0-9_-])${SECRET_KEY_NAME})(\s*[=:]\s*)(?:"(?:\\.|[^\\"\r\n])*"?|'(?:\\.|[^\\'\r\n])*'?|[^\s&;,)\]}"'\`]+)`,
  'gi'
)

const DIAGNOSTIC_PATTERNS: readonly (readonly [
  RegExp,
  Exclude<TailscaleStderrDiagnostic, 'unknown'>
])[] = [
  [/handler does not exist/i, 'no-existing-handler'],
  [/not logged in|logged out|needs? login/i, 'not-logged-in'],
  [
    /doesn't appear to be running|tailscaled\.service not running|tailscale is stopped|tailscaled: the system cannot find the file specified|failed to connect to local tailscale[\s\S]*(connection refused|no such file or directory|cannot find the file)/i,
    'not-running'
  ],
  [/permission denied|access denied|must be root|operation not permitted/i, 'permission-denied'],
  [/doesn't support connecting to remote destinations/i, 'unsupported-target']
]

export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function redactTailscaleStderr(stderr: string): string {
  return stderr
    .replace(URL_RE, (raw) =>
      raw
        .replace(/^((?:https?(?:\+insecure)?|wss?):\/\/)[^/?#]+@/i, '$1[redacted]@')
        .replace(/[?#].*$/, '')
    )
    .replace(QUOTED_HEADER_RE, '$1"[redacted]"')
    .replace(AUTH_HEADER_RE, '$1[redacted]')
    .replace(COOKIE_HEADER_RE, '$1[redacted]')
    .replace(BEARER_RE, '$1 [redacted]')
    .replace(AUTH_KEY_RE, '[redacted-auth-key]')
    .replace(NODE_KEY_RE, '[redacted-key]')
    .replace(AUTH_FLAG_RE, '$1=[redacted]')
    .replace(SECRET_KV_RE, (_match, key: string, sep: string) =>
      key.startsWith('"') || key.startsWith("'")
        ? `${key}${sep}"[redacted]"`
        : `${key}${sep}[redacted]`
    )
}

export function classifyTailscaleStderr(stderr: string): TailscaleStderrDiagnostic | undefined {
  if (stderr.trim().length === 0) {
    return undefined
  }
  return DIAGNOSTIC_PATTERNS.find(([pattern]) => pattern.test(stderr))?.[1] ?? 'unknown'
}

function defaultBinary(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'tailscale.exe' : 'tailscale'
}

async function defaultCheckExecutable(
  filePath: string,
  platform: NodeJS.Platform
): Promise<boolean> {
  try {
    const info = await stat(filePath)
    if (!info.isFile()) {
      return false
    }
    await access(filePath, platform === 'win32' ? constants.F_OK : constants.X_OK)
    return true
  } catch {
    return false
  }
}

export async function findTailscaleBinary(
  options: TailscaleBinaryOptions = {}
): Promise<string | null> {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const isWin = platform === 'win32'
  const pathApi = isWin ? win32 : posix
  const name = defaultBinary(platform)
  const rawPath = isWin
    ? ((env.PATH && env.PATH.trim().length > 0 ? env.PATH : env.Path) ?? '')
    : (env.PATH ?? '')
  const candidates = new Set<string>()
  for (const dir of rawPath.split(isWin ? ';' : ':')) {
    const trimmed = dir.trim()
    if (trimmed.length > 0) {
      candidates.add(pathApi.join(trimmed, name))
    }
  }
  if (isWin) {
    for (const root of [env.ProgramFiles, env['ProgramFiles(x86)']]) {
      if (root) {
        candidates.add(win32.join(root, 'Tailscale', name))
      }
    }
  } else if (platform === 'darwin') {
    candidates.add('/Applications/Tailscale.app/Contents/MacOS/Tailscale')
    candidates.add('/opt/homebrew/bin/tailscale')
    candidates.add('/usr/local/bin/tailscale')
  } else {
    candidates.add('/usr/bin/tailscale')
    candidates.add('/usr/local/bin/tailscale')
  }
  const check =
    options.checkExecutable ?? ((filePath: string) => defaultCheckExecutable(filePath, platform))
  for (const candidate of candidates) {
    if (await check(candidate)) {
      return candidate
    }
  }
  return null
}

export async function runTailscaleCommand(
  subcommand: 'status' | 'debug' | 'serve',
  args: readonly string[],
  timeoutMs: number,
  options: TailscaleCommandOptions
): Promise<TailscaleResult<string>> {
  const platform = options.platform ?? process.platform
  const program = options.binary ?? defaultBinary(platform)
  const run = options.run ?? runProcess
  const effectiveTimeout = options.timeoutMs ?? timeoutMs
  let result: Awaited<ReturnType<typeof runProcess>>
  try {
    result = await run({
      program,
      args,
      timeoutMs: effectiveTimeout,
      maxOutputBytes: MAX_CLI_OUTPUT_BYTES,
      killOnOutputLimit: true
    })
  } catch {
    return {
      ok: false,
      error: { kind: 'spawn', message: `Failed to spawn tailscale ${subcommand}.` }
    }
  }
  if (result.timedOut) {
    return {
      ok: false,
      error: {
        kind: 'timeout',
        message: `tailscale ${subcommand} timed out after ${effectiveTimeout}ms.`
      }
    }
  }
  if (result.code !== 0) {
    const diagnostic = classifyTailscaleStderr(result.stderr)
    const redacted = redactTailscaleStderr(result.stderr).trim()
    return {
      ok: false,
      error: {
        kind: 'exit',
        message: `tailscale ${subcommand} exited with code ${result.code ?? 'null'}.`,
        exitCode: result.code,
        ...(diagnostic !== undefined ? { diagnostic } : {}),
        ...(redacted.length > 0 ? { stderr: redacted } : {})
      }
    }
  }
  return { ok: true, value: result.stdout }
}
