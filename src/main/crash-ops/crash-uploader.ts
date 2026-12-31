import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import {
  CRASH_ENVELOPE_SCHEMA_VERSION,
  type CrashEnvelope
} from '../../shared/crash-ops/crash-diagnostics-format'
import { listCrashEnvelopes, resolveCrashReportsDir } from './crash-ring-buffer'
import { scrubCrashEnvelope } from './crash-scrubber'

const UPLOAD_TIMEOUT_MS = 5_000
const MAX_UPLOADED_IDS = 50
const UPLOADED_IDS_FILENAME = '.uploaded-ids.json'

export type CrashUploadResult =
  | { ok: true; status: number }
  | {
      ok: false
      status: number | null
      reason: 'disabled' | 'not_configured' | 'network_error' | 'http_error'
    }

export type UploadCrashEnvelopeOptions = {
  optedIn?: boolean
  explicitUserAction?: boolean
  uploadUrl?: string | null
  env?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
  timeoutMs?: number
  dir?: string
}

export type FlushOptInCrashEnvelopesOptions = {
  optedIn: boolean
  uploadUrl?: string | null
  env?: NodeJS.ProcessEnv
  fetchImpl?: typeof fetch
  dir?: string
  maxPerFlush?: number
}

function isTruthyEnvFlag(value: string | undefined): boolean {
  if (!value) {
    return false
  }
  const normalized = value.trim().toLowerCase()
  return normalized === '1' || normalized === 'true' || normalized === 'yes'
}

export function isCrashUploadBlockedByEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    isTruthyEnvFlag(env.DO_NOT_TRACK) ||
    isTruthyEnvFlag(env.CERUDEN_TELEMETRY_DISABLED) ||
    isTruthyEnvFlag(env.CERUDEN_DIAGNOSTICS_DISABLED) ||
    isTruthyEnvFlag(env.CI)
  )
}

export function resolveCrashUploadUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.CERUDEN_CRASH_UPLOAD_URL?.trim()
  if (!raw) {
    return null
  }
  try {
    const parsed = new URL(raw)
    if (parsed.protocol === 'https:') {
      return parsed.toString()
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

export function isAutoCrashUploadAllowed(options: {
  optedIn: boolean
  uploadUrl?: string | null
  env?: NodeJS.ProcessEnv
}): boolean {
  const env = options.env ?? process.env
  if (!options.optedIn || isCrashUploadBlockedByEnv(env)) {
    return false
  }
  const url = options.uploadUrl !== undefined ? options.uploadUrl : resolveCrashUploadUrl(env)
  return typeof url === 'string' && url.length > 0
}

async function readUploadedIds(dir: string): Promise<string[]> {
  try {
    const raw = await fs.readFile(path.join(dir, UPLOADED_IDS_FILENAME), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .slice(-MAX_UPLOADED_IDS)
  } catch {
    return []
  }
}

async function rememberUploadedId(dir: string, id: string): Promise<void> {
  try {
    const existing = await readUploadedIds(dir)
    if (existing.includes(id)) {
      return
    }
    const next = [...existing, id].slice(-MAX_UPLOADED_IDS)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, UPLOADED_IDS_FILENAME), `${JSON.stringify(next)}\n`, {
      encoding: 'utf8',
      mode: 0o600
    })
  } catch {
    // Upload already succeeded; marker failure must never break crash reporting.
  }
}

export async function uploadCrashEnvelope(
  envelope: CrashEnvelope,
  options: UploadCrashEnvelopeOptions = {}
): Promise<CrashUploadResult> {
  const env = options.env ?? process.env
  const explicit = options.explicitUserAction === true
  const optedIn = options.optedIn === true

  if (!explicit && !isAutoCrashUploadAllowed({ optedIn, uploadUrl: options.uploadUrl, env })) {
    const configured =
      options.uploadUrl !== undefined
        ? Boolean(options.uploadUrl)
        : Boolean(resolveCrashUploadUrl(env))
    return { ok: false, status: null, reason: configured ? 'disabled' : 'not_configured' }
  }

  const endpoint = options.uploadUrl !== undefined ? options.uploadUrl : resolveCrashUploadUrl(env)
  if (!endpoint) {
    return { ok: false, status: null, reason: 'not_configured' }
  }

  const payload = scrubCrashEnvelope(envelope, { env })
  const fetchFn = options.fetchImpl ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? UPLOAD_TIMEOUT_MS

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ceruden-schema-version': String(CRASH_ENVELOPE_SCHEMA_VERSION)
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    })
    if (!response.ok) {
      return { ok: false, status: response.status, reason: 'http_error' }
    }
    if (options.dir) {
      await rememberUploadedId(options.dir, payload.id)
    }
    return { ok: true, status: response.status }
  } catch {
    return { ok: false, status: null, reason: 'network_error' }
  }
}

export async function flushOptInCrashEnvelopes(
  options: FlushOptInCrashEnvelopesOptions
): Promise<{ attempted: number; uploaded: number }> {
  const env = options.env ?? process.env
  if (!isAutoCrashUploadAllowed({ optedIn: options.optedIn, uploadUrl: options.uploadUrl, env })) {
    return { attempted: 0, uploaded: 0 }
  }
  const dir = options.dir ?? resolveCrashReportsDir(undefined, env)
  const [envelopes, uploadedIds] = await Promise.all([
    listCrashEnvelopes({ dir, limit: options.maxPerFlush ?? 5 }),
    readUploadedIds(dir)
  ])
  const seen = new Set(uploadedIds)
  let attempted = 0
  let uploaded = 0
  for (const envelope of envelopes) {
    if (seen.has(envelope.id)) {
      continue
    }
    attempted += 1
    const result = await uploadCrashEnvelope(envelope, {
      optedIn: options.optedIn,
      uploadUrl: options.uploadUrl,
      env,
      fetchImpl: options.fetchImpl,
      dir
    })
    if (result.ok) {
      uploaded += 1
    }
  }
  return { attempted, uploaded }
}
