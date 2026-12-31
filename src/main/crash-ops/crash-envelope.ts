import crypto from 'node:crypto'
import os from 'node:os'
import process from 'node:process'
import {
  CRASH_ENVELOPE_SCHEMA_VERSION,
  type CrashEnvelope,
  type CrashEventKind,
  type CrashProcessRole
} from '../../shared/crash-ops/crash-diagnostics-format'
import {
  scrubCrashEnvelope,
  scrubCrashText,
  scrubStackFrames,
  type CrashScrubOptions
} from './crash-scrubber'

export type BuildCrashEnvelopeInput = {
  role: CrashProcessRole
  kind: CrashEventKind
  error: unknown
  appVersion?: string
  timestampMs?: number
  uptimeSec?: number
  id?: string
  scrubOptions?: CrashScrubOptions
}

const VALID_ROLES = new Set<string>(['fast-window-engine', 'electron-main', 'chat-window'])
const VALID_KINDS = new Set<string>([
  'uncaughtException',
  'unhandledRejection',
  'panic',
  'rendererError'
])

function readUnknownProperty(target: unknown, key: string): unknown {
  try {
    if (target === null || (typeof target !== 'object' && typeof target !== 'function')) {
      return undefined
    }
    return Reflect.get(target, key)
  } catch {
    return undefined
  }
}

function safeString(value: unknown, fallback = ''): string {
  try {
    if (typeof value === 'string') {
      return value
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value)
    }
    return fallback
  } catch {
    return fallback
  }
}

function extractErrorParts(error: unknown): {
  name: string
  code: string | null
  message: string
  stack: string | undefined
} {
  let isError = false
  try {
    isError = error instanceof Error
  } catch {
    isError = false
  }
  const rawName = readUnknownProperty(error, 'name')
  const rawCode = readUnknownProperty(error, 'code')
  const rawMessage = readUnknownProperty(error, 'message')
  const rawStack = readUnknownProperty(error, 'stack')

  const name = isError
    ? safeString(rawName, 'Error') || 'Error'
    : typeof rawName === 'string' && rawName.trim()
      ? rawName
      : typeof error === 'string'
        ? 'Error'
        : typeof error

  const codeStr = safeString(rawCode).trim()
  const message =
    typeof rawMessage === 'string'
      ? rawMessage
      : typeof error === 'string'
        ? error
        : isError
          ? ''
          : safeString(error, '[unprintable error]')

  return {
    name,
    code: codeStr ? codeStr : null,
    message,
    stack: typeof rawStack === 'string' ? rawStack : undefined
  }
}

export function buildCrashEnvelope(input: BuildCrashEnvelopeInput): CrashEnvelope {
  const parts = extractErrorParts(input.error)
  const scrub = input.scrubOptions ?? {}
  const timestampMs = input.timestampMs ?? Date.now()
  const appVersion = input.appVersion ?? process.env.CERUDEN_APP_VERSION ?? 'unknown'
  const uptimeSec = input.uptimeSec ?? process.uptime()

  const rawEnvelope: CrashEnvelope = {
    schemaVersion: CRASH_ENVELOPE_SCHEMA_VERSION,
    id: input.id ?? crypto.randomUUID(),
    timestamp: new Date(timestampMs).toISOString(),
    appVersion: scrubCrashText(appVersion, { ...scrub, maxLength: 40 }),
    os: process.platform,
    osRelease: os.release(),
    arch: process.arch,
    role: input.role,
    kind: input.kind,
    errorName: scrubCrashText(parts.name, { ...scrub, maxLength: 80 }),
    errorCode: parts.code ? scrubCrashText(parts.code, { ...scrub, maxLength: 64 }) : null,
    errorMessage: scrubCrashText(parts.message, { ...scrub, maxLength: 240 }),
    stackFrames: scrubStackFrames(parts.stack, scrub),
    uptimeSec: Number.isFinite(uptimeSec) ? Math.max(0, Math.round(uptimeSec)) : 0
  }

  return scrubCrashEnvelope(rawEnvelope, scrub)
}

function isCrashProcessRole(value: unknown): value is CrashProcessRole {
  return typeof value === 'string' && VALID_ROLES.has(value)
}

function isCrashEventKind(value: unknown): value is CrashEventKind {
  return typeof value === 'string' && VALID_KINDS.has(value)
}

export function parseCrashEnvelope(raw: unknown): CrashEnvelope | null {
  if (raw === null || typeof raw !== 'object') {
    return null
  }
  const schemaVersion = Reflect.get(raw, 'schemaVersion')
  const id = Reflect.get(raw, 'id')
  const timestamp = Reflect.get(raw, 'timestamp')
  const appVersion = Reflect.get(raw, 'appVersion')
  const osName = Reflect.get(raw, 'os')
  const osRelease = Reflect.get(raw, 'osRelease')
  const arch = Reflect.get(raw, 'arch')
  const role = Reflect.get(raw, 'role')
  const kind = Reflect.get(raw, 'kind')
  const errorName = Reflect.get(raw, 'errorName')
  const errorCode = Reflect.get(raw, 'errorCode')
  const errorMessage = Reflect.get(raw, 'errorMessage')
  const stackFrames = Reflect.get(raw, 'stackFrames')
  const uptimeSec = Reflect.get(raw, 'uptimeSec')

  if (
    schemaVersion !== CRASH_ENVELOPE_SCHEMA_VERSION ||
    typeof id !== 'string' ||
    typeof timestamp !== 'string' ||
    typeof appVersion !== 'string' ||
    typeof osName !== 'string' ||
    typeof arch !== 'string' ||
    !isCrashProcessRole(role) ||
    !isCrashEventKind(kind) ||
    typeof errorName !== 'string' ||
    (errorCode !== null && errorCode !== undefined && typeof errorCode !== 'string') ||
    typeof errorMessage !== 'string' ||
    !Array.isArray(stackFrames)
  ) {
    return null
  }

  return scrubCrashEnvelope({
    schemaVersion: CRASH_ENVELOPE_SCHEMA_VERSION,
    id,
    timestamp,
    appVersion,
    os: osName,
    osRelease: typeof osRelease === 'string' ? osRelease : '',
    arch,
    role,
    kind,
    errorName,
    errorCode: typeof errorCode === 'string' ? errorCode : null,
    errorMessage,
    stackFrames: stackFrames.filter((item): item is string => typeof item === 'string'),
    uptimeSec: typeof uptimeSec === 'number' && Number.isFinite(uptimeSec) ? uptimeSec : 0
  })
}
