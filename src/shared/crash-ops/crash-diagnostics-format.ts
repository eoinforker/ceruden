import { sanitizeCrashReportString } from '../crash-reporting/crash-report-redaction'
import { sliceAtCodeUnitLimit } from '../text/surrogate-safe-text-slice'

export const CERUDEN_GITHUB_ISSUES_URL = 'https://github.com/eoinforker/ceruden/issues/new'
export const CRASH_ENVELOPE_SCHEMA_VERSION = 1

export type CrashProcessRole = 'fast-window-engine' | 'electron-main' | 'chat-window'
export type CrashEventKind = 'uncaughtException' | 'unhandledRejection' | 'panic' | 'rendererError'
export type DiagnosticsAppMode = 'full-window' | 'fast-window' | 'web' | 'headless'

export type CrashEnvelope = {
  schemaVersion: 1
  id: string
  timestamp: string
  appVersion: string
  os: string
  osRelease: string
  arch: string
  role: CrashProcessRole
  kind: CrashEventKind
  errorName: string
  errorCode: string | null
  errorMessage: string
  stackFrames: string[]
  uptimeSec: number
}

export type CrashOpsDiagnosticsSummary = {
  appVersion: string
  platform: string
  osRelease: string
  arch: string
  mode: DiagnosticsAppMode
  uploadConfigured: boolean
  latestCrash: CrashEnvelope | null
}

export type CrashDiagnosticsInput = {
  appVersion: string
  platform: string
  osRelease?: string
  arch: string
  mode: DiagnosticsAppMode
  errorName?: string
  errorCode?: string | null
  errorMessage?: string
  boundaryId?: string
  surface?: string
  stackFrames?: readonly string[]
  recentCrash?: CrashEnvelope | null
}

const MAX_ISSUE_URL_LENGTH = 2_000
const MAX_TITLE_LENGTH = 120
const MAX_STACK_FRAMES_IN_CLIPBOARD = 10
const MAX_STACK_FRAMES_IN_ISSUE = 6

const EXTRA_PROMPT_PATTERN =
  /((?:"|\b)(?:prompt|user[_-]?prompt|system[_-]?prompt|assistant[_-]?message|user[_-]?message|messages|conversation)"?\s*[:=]\s*)(?:"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'|\[[^\]]*\]|[^\s,;}\]]+)/gi
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g
const BASIC_AUTH_PATTERN = /\bBasic\s+[A-Za-z0-9+/=]{12,}/gi
const HOME_DIR_PATTERN =
  /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\|[A-Za-z]:\/Users\/)[^\s"'`<>)]+/gi
const GOOGLE_API_KEY_PATTERN = /\bAIza[0-9A-Za-z_-]{30,}\b/g

export function scrubDiagnosticsText(raw: string, maxLength = 240): string {
  const preScrubbed = raw
    .replace(EXTRA_PROMPT_PATTERN, '$1[redacted-prompt]')
    .replace(JWT_PATTERN, '[redacted-secret]')
    .replace(BASIC_AUTH_PATTERN, 'Basic [redacted-secret]')
    .replace(GOOGLE_API_KEY_PATTERN, '[redacted-secret]')
    .replace(HOME_DIR_PATTERN, '[redacted-path]')
  return sanitizeCrashReportString(preScrubbed, maxLength)
}

function formatErrorHeadline(input: {
  errorName?: string
  errorCode?: string | null
  errorMessage?: string
}): string | null {
  const name = input.errorName ? scrubDiagnosticsText(input.errorName, 80) : ''
  const code = input.errorCode ? scrubDiagnosticsText(input.errorCode, 40) : ''
  const message = input.errorMessage ? scrubDiagnosticsText(input.errorMessage, 180) : ''
  if (!name && !code && !message) {
    return null
  }
  const head = [name || 'Error', code ? `(${code})` : ''].filter(Boolean).join(' ')
  return message ? `${head}: ${message}` : head
}

function normalizeStackFrames(frames: readonly string[] | undefined, maxCount: number): string[] {
  if (!frames || frames.length === 0) {
    return []
  }
  return frames
    .slice(0, maxCount)
    .map((frame) => scrubDiagnosticsText(frame.trim(), 180))
    .filter((frame) => frame.length > 0)
}

export function formatDiagnosticsClipboardText(input: CrashDiagnosticsInput): string {
  const osLine = input.osRelease
    ? `${input.platform} ${scrubDiagnosticsText(input.osRelease, 64)} (${input.arch})`
    : `${input.platform} (${input.arch})`
  const lines = [
    'Ceruden Diagnostics',
    `Version: ${scrubDiagnosticsText(input.appVersion || 'unknown', 40)}`,
    `OS: ${osLine}`,
    `Mode: ${input.mode}`
  ]

  if (input.surface || input.boundaryId) {
    const surface = input.surface ? scrubDiagnosticsText(input.surface, 60) : 'unknown'
    const boundary = input.boundaryId ? scrubDiagnosticsText(input.boundaryId, 80) : 'unknown'
    lines.push(`Surface: ${surface} (${boundary})`)
  }

  const headline = formatErrorHeadline(input)
  if (headline) {
    lines.push(`Error: ${headline}`)
  }

  const frames = normalizeStackFrames(input.stackFrames, MAX_STACK_FRAMES_IN_CLIPBOARD)
  if (frames.length > 0) {
    lines.push('Stack:', ...frames.map((frame) => `  ${frame}`))
  }

  if (input.recentCrash) {
    const crashHeadline = formatErrorHeadline(input.recentCrash)
    lines.push(
      `Last crash: [${input.recentCrash.role}/${input.recentCrash.kind}] ${crashHeadline ?? 'Unknown error'} (uptime ${input.recentCrash.uptimeSec}s)`
    )
    const crashFrames = normalizeStackFrames(
      input.recentCrash.stackFrames,
      MAX_STACK_FRAMES_IN_ISSUE
    )
    if (crashFrames.length > 0) {
      lines.push('Last crash stack:', ...crashFrames.map((frame) => `  ${frame}`))
    }
  }

  return lines.join('\n')
}

export function buildPrefilledGitHubIssueUrl(input: CrashDiagnosticsInput): string {
  const headline =
    formatErrorHeadline(input) ??
    (input.recentCrash ? formatErrorHeadline(input.recentCrash) : null)
  const rawTitle = headline
    ? `Crash: ${headline}`
    : `Bug report: Ceruden ${scrubDiagnosticsText(input.appVersion || 'unknown', 32)}`
  const title = sliceAtCodeUnitLimit(rawTitle, MAX_TITLE_LENGTH)

  const osLine = input.osRelease
    ? `${input.platform} ${scrubDiagnosticsText(input.osRelease, 64)} (${input.arch})`
    : `${input.platform} (${input.arch})`

  const bodyLines = [
    '### Environment',
    `- Version: ${scrubDiagnosticsText(input.appVersion || 'unknown', 40)}`,
    `- OS: ${osLine}`,
    `- Mode: ${input.mode}`
  ]

  if (input.surface || input.boundaryId) {
    bodyLines.push(
      `- Surface: ${scrubDiagnosticsText(input.surface ?? 'unknown', 60)} (${scrubDiagnosticsText(input.boundaryId ?? 'unknown', 80)})`
    )
  }

  if (headline) {
    bodyLines.push('', '### Error summary', '```text', headline)
    const frames = normalizeStackFrames(
      input.stackFrames?.length ? input.stackFrames : input.recentCrash?.stackFrames,
      MAX_STACK_FRAMES_IN_ISSUE
    )
    for (const frame of frames) {
      bodyLines.push(frame)
    }
    bodyLines.push('```')
  }

  bodyLines.push('', '### Steps to reproduce', '1. ')

  const buildUrl = (body: string): string => {
    const params = new URLSearchParams({ title, body })
    return `${CERUDEN_GITHUB_ISSUES_URL}?${params.toString()}`
  }

  let body = bodyLines.join('\n')
  let url = buildUrl(body)
  while (url.length > MAX_ISSUE_URL_LENGTH && body.length > 80) {
    body = `${sliceAtCodeUnitLimit(body, Math.floor(body.length * 0.8)).trimEnd()}\n...`
    url = buildUrl(body)
  }
  return url
}
