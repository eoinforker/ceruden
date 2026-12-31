import os from 'node:os'
import process from 'node:process'
import type { CrashEnvelope } from '../../shared/crash-ops/crash-diagnostics-format'
import { sanitizeCrashReportString } from '../../shared/crash-reporting/crash-report-redaction'
import { sliceAtCodeUnitLimit } from '../../shared/text/surrogate-safe-text-slice'

export type CrashScrubOptions = {
  homeDir?: string
  username?: string
  env?: NodeJS.ProcessEnv
  repoPaths?: readonly string[]
  maxLength?: number
}

const MAX_MESSAGE_LENGTH = 240
const MAX_STACK_FRAMES = 20
const MAX_STACK_FRAME_LENGTH = 200
const MIN_ENV_SECRET_LENGTH = 8
const MIN_USERNAME_LENGTH = 3

const SECRET_ENV_KEY_PATTERN =
  /(?:KEY|TOKEN|SECRET|PASS(?:WORD)?|AUTH|CREDENTIAL|COOKIE|PRIVATE|BEARER|SESSION)/i

const EXTRA_SECRET_PATTERNS: readonly RegExp[] = [
  /\bsk-(?:ant-|proj-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9_]{16,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{16,}\b/g,
  /\bglpat-[A-Za-z0-9_-]{16,}\b/g,
  /\bxox[baprse]-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/-]{12,}/gi,
  /\bBasic\s+[A-Za-z0-9+/=]{12,}/gi,
  /\beyJ[A-Za-z0-9_-]{6,}\.eyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g
]

const PROMPT_PAYLOAD_PATTERN =
  /((?:"|\b)(?:prompt|user[_-]?prompt|system[_-]?prompt|assistant[_-]?message|user[_-]?message|messages|conversation)"?\s*[:=]\s*)(?:"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'|\[[^\]]*\]|[^\s,;}\]]+)/gi

// Normalize known app-relative segments in stack frames before path redaction strips absolute roots.
const APP_FRAME_PATH_PATTERN =
  /(?<!<app>|<node_modules>)(?:file:\/\/)?(?:[A-Za-z]:[\\/]|\/)[^\s"'`<>():]*?[\\/]((?:out[\\/](?:main|preload|renderer|cli)|src[\\/](?:main|preload|renderer|shared|cli)|native[\\/][A-Za-z0-9._-]+|app\.asar|node_modules)[\\/][^\s"'`<>():]+)/gi

const HOME_PATH_PATTERN =
  /(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\|[A-Za-z]:\/Users\/)[^\s"'`<>):]+/gi

const WINDOWS_FORWARD_PATH_PATTERN = /\b[A-Za-z]:\/[^\s"'`<>):]+/g
const TILDE_PATH_PATTERN = /(?:^|(?<=[\s("'`,=]))~\/[^\s"'`<>):]+/g

function safeHomeDir(override?: string): string {
  if (override !== undefined) {
    return override
  }
  try {
    return os.homedir()
  } catch {
    return ''
  }
}

function safeUsername(override?: string): string {
  if (override !== undefined) {
    return override
  }
  try {
    return os.userInfo().username
  } catch {
    return process.env.USER ?? process.env.USERNAME ?? ''
  }
}

function collectSecretEnvValues(env: NodeJS.ProcessEnv): string[] {
  const values: string[] = []
  for (const [key, rawValue] of Object.entries(env)) {
    if (!SECRET_ENV_KEY_PATTERN.test(key) || typeof rawValue !== 'string') {
      continue
    }
    const trimmed = rawValue.trim()
    if (trimmed.length >= MIN_ENV_SECRET_LENGTH) {
      values.push(trimmed)
    }
  }
  // Longer secrets first so substrings never leave partial tokens behind.
  values.sort((left, right) => right.length - left.length)
  return values
}

function replaceAllLiteral(input: string, needle: string, replacement: string): string {
  if (!needle || !input.includes(needle)) {
    return input
  }
  return input.split(needle).join(replacement)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function normalizeAppRelativePath(segment: string): string {
  const forward = segment.replace(/\\/g, '/')
  if (forward.startsWith('node_modules/')) {
    return `<${forward.slice(0, 'node_modules'.length)}>${forward.slice('node_modules'.length)}`
  }
  if (forward.startsWith('app.asar/')) {
    return `<app>${forward.slice('app.asar'.length)}`
  }
  return `<app>/${forward}`
}

function applyCommonScrubbing(
  raw: string,
  options: CrashScrubOptions,
  preserveAppFrames: boolean
): string {
  let text = raw
  const env = options.env ?? process.env
  for (const secret of collectSecretEnvValues(env)) {
    text = replaceAllLiteral(text, secret, '[redacted-secret]')
  }

  text = text.replace(PROMPT_PAYLOAD_PATTERN, '$1[redacted-prompt]')
  for (const pattern of EXTRA_SECRET_PATTERNS) {
    text = text.replace(pattern, '[redacted-secret]')
  }

  const preservedFrames: string[] = []
  if (preserveAppFrames) {
    text = text.replace(APP_FRAME_PATH_PATTERN, (_match, relative: string) => {
      const normalized = normalizeAppRelativePath(relative)
      const token = `__CERUDEN_FRAME_${preservedFrames.length}__`
      preservedFrames.push(normalized)
      return token
    })
  }

  if (options.repoPaths) {
    for (const repoPath of options.repoPaths) {
      if (!repoPath) {
        continue
      }
      text = replaceAllLiteral(text, repoPath, '<repo>')
      text = replaceAllLiteral(text, repoPath.replace(/\\/g, '/'), '<repo>')
    }
  }

  const homeDir = safeHomeDir(options.homeDir)
  if (homeDir.length > 1) {
    text = replaceAllLiteral(text, homeDir, '<home>')
    text = replaceAllLiteral(text, homeDir.replace(/\\/g, '/'), '<home>')
  }

  text = text
    .replace(HOME_PATH_PATTERN, '[redacted-path]')
    .replace(WINDOWS_FORWARD_PATH_PATTERN, '[redacted-path]')
    .replace(TILDE_PATH_PATTERN, '[redacted-path]')

  const maxLength = options.maxLength ?? MAX_MESSAGE_LENGTH
  // Apply shared path + credential + secret assignment sanitization with headroom before username pass.
  text = sanitizeCrashReportString(text, Math.max(maxLength * 2, 1_024))

  for (let index = 0; index < preservedFrames.length; index += 1) {
    text = replaceAllLiteral(text, `__CERUDEN_FRAME_${index}__`, preservedFrames[index])
  }

  const username = safeUsername(options.username)
  if (username.length >= MIN_USERNAME_LENGTH) {
    const userPattern = new RegExp(
      `(?<![A-Za-z0-9_])${escapeRegExp(username)}(?![A-Za-z0-9_])`,
      'g'
    )
    text = text.replace(userPattern, '<user>')
  }

  return text.length > maxLength ? `${sliceAtCodeUnitLimit(text, maxLength)}...` : text
}

export function scrubCrashText(raw: string, options: CrashScrubOptions = {}): string {
  return applyCommonScrubbing(raw, options, false)
}

export function scrubStackFrames(
  stack: string | undefined,
  options: CrashScrubOptions = {}
): string[] {
  if (!stack) {
    return []
  }
  const lines = stack.split(/\r?\n/)
  const frames: string[] = []
  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) {
      continue
    }
    // Skip leading "ErrorName: message" lines; errorMessage is captured and scrubbed separately.
    if (frames.length === 0 && !trimmed.startsWith('at ') && !/^\s*\d+:\s/.test(trimmed)) {
      continue
    }
    const scrubbed = applyCommonScrubbing(
      trimmed,
      { ...options, maxLength: MAX_STACK_FRAME_LENGTH },
      true
    )
    if (scrubbed) {
      frames.push(scrubbed)
    }
    if (frames.length >= MAX_STACK_FRAMES) {
      break
    }
  }
  return frames
}

export function scrubCrashEnvelope(
  envelope: CrashEnvelope,
  options: CrashScrubOptions = {}
): CrashEnvelope {
  return {
    schemaVersion: 1,
    id: scrubCrashText(envelope.id, { ...options, maxLength: 64 }),
    timestamp: scrubCrashText(envelope.timestamp, { ...options, maxLength: 40 }),
    appVersion: scrubCrashText(envelope.appVersion, { ...options, maxLength: 40 }),
    os: scrubCrashText(envelope.os, { ...options, maxLength: 32 }),
    osRelease: scrubCrashText(envelope.osRelease, { ...options, maxLength: 64 }),
    arch: scrubCrashText(envelope.arch, { ...options, maxLength: 32 }),
    role: envelope.role,
    kind: envelope.kind,
    errorName: scrubCrashText(envelope.errorName, { ...options, maxLength: 80 }),
    errorCode:
      envelope.errorCode !== null
        ? scrubCrashText(envelope.errorCode, { ...options, maxLength: 64 })
        : null,
    errorMessage: scrubCrashText(envelope.errorMessage, {
      ...options,
      maxLength: MAX_MESSAGE_LENGTH
    }),
    stackFrames: envelope.stackFrames
      .slice(0, MAX_STACK_FRAMES)
      .map((frame) =>
        applyCommonScrubbing(frame, { ...options, maxLength: MAX_STACK_FRAME_LENGTH }, true)
      ),
    uptimeSec: Number.isFinite(envelope.uptimeSec) ? Math.max(0, Math.round(envelope.uptimeSec)) : 0
  }
}
