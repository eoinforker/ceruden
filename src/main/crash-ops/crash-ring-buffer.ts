import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import type { CrashEnvelope } from '../../shared/crash-ops/crash-diagnostics-format'
import { parseCrashEnvelope } from './crash-envelope'
import { scrubCrashEnvelope } from './crash-scrubber'

export const CRASH_RING_BUFFER_MAX_FILES = 20
export const CRASH_REPORTS_DIR_NAME = 'crash-reports'

const CRASH_FILE_PATTERN = /^crash-\d+-[a-z0-9-]+\.json$/

export type WriteCrashEnvelopeOptions = {
  dir?: string
  maxFiles?: number
  timestampMs?: number
}

export type ListCrashEnvelopesOptions = {
  dir?: string
  limit?: number
}

export function resolveCrashReportsDir(
  userDataPath?: string,
  env: NodeJS.ProcessEnv = process.env
): string {
  const explicit = userDataPath?.trim()
  if (explicit) {
    return path.join(explicit, CRASH_REPORTS_DIR_NAME)
  }
  const fromPathEnv = env.CERUDEN_USER_DATA_PATH?.trim()
  if (fromPathEnv) {
    return path.join(fromPathEnv, CRASH_REPORTS_DIR_NAME)
  }
  const fromDataEnv = env.CERUDEN_USER_DATA?.trim()
  if (fromDataEnv) {
    return path.join(fromDataEnv, CRASH_REPORTS_DIR_NAME)
  }
  if (process.platform === 'darwin') {
    return path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'ceruden',
      CRASH_REPORTS_DIR_NAME
    )
  }
  if (process.platform === 'win32') {
    const appData = env.APPDATA?.trim() || path.join(os.homedir(), 'AppData', 'Roaming')
    return path.join(appData, 'ceruden', CRASH_REPORTS_DIR_NAME)
  }
  const configHome = env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), '.config')
  return path.join(configHome, 'ceruden', CRASH_REPORTS_DIR_NAME)
}

function sanitizeFileSegment(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 24)
  return cleaned || 'unknown'
}

function buildEnvelopeFilename(envelope: CrashEnvelope, timestampMs?: number): string {
  const parsed = timestampMs ?? Date.parse(envelope.timestamp)
  const safeMs = Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0
  const paddedMs = String(safeMs).padStart(15, '0')
  const idToken = sanitizeFileSegment(envelope.id.slice(0, 8))
  return `crash-${paddedMs}-${envelope.role}-${idToken}.json`
}

async function listSortedCrashFilenames(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir)
    return entries.filter((name) => CRASH_FILE_PATTERN.test(name)).sort()
  } catch (error) {
    if (error !== null && typeof error === 'object' && Reflect.get(error, 'code') === 'ENOENT') {
      return []
    }
    throw error
  }
}

async function pruneOldestCrashFiles(dir: string, maxFiles: number): Promise<void> {
  const cap = Math.max(1, maxFiles)
  const files = await listSortedCrashFilenames(dir)
  if (files.length <= cap) {
    return
  }
  const overflow = files.slice(0, files.length - cap)
  await Promise.all(
    overflow.map((filename) => fs.unlink(path.join(dir, filename)).catch(() => undefined))
  )
}

export async function writeCrashEnvelope(
  envelope: CrashEnvelope,
  options: WriteCrashEnvelopeOptions = {}
): Promise<string> {
  const dir = options.dir ?? resolveCrashReportsDir()
  const maxFiles = options.maxFiles ?? CRASH_RING_BUFFER_MAX_FILES
  const scrubbed = scrubCrashEnvelope(envelope)
  const filename = buildEnvelopeFilename(scrubbed, options.timestampMs)
  const targetPath = path.join(dir, filename)
  const tempPath = `${targetPath}.${process.pid}.tmp`
  const payload = `${JSON.stringify(scrubbed, null, 2)}\n`

  await fs.mkdir(dir, { recursive: true })
  try {
    await fs.writeFile(tempPath, payload, { encoding: 'utf8', mode: 0o600 })
    await fs.rename(tempPath, targetPath)
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined)
    throw error
  }
  await pruneOldestCrashFiles(dir, maxFiles)
  return targetPath
}

export async function listCrashEnvelopes(
  options: ListCrashEnvelopesOptions = {}
): Promise<CrashEnvelope[]> {
  const dir = options.dir ?? resolveCrashReportsDir()
  const limit = Math.max(1, options.limit ?? CRASH_RING_BUFFER_MAX_FILES)
  const files = await listSortedCrashFilenames(dir)
  const newestFirst = files.slice(-limit).toReversed()
  const envelopes: CrashEnvelope[] = []

  for (const filename of newestFirst) {
    try {
      const raw = await fs.readFile(path.join(dir, filename), 'utf8')
      const parsed = parseCrashEnvelope(JSON.parse(raw))
      if (parsed) {
        envelopes.push(parsed)
      }
    } catch {
      // Skip malformed or concurrently pruned files without failing diagnostics.
    }
  }
  return envelopes
}

export async function getLatestCrashEnvelope(
  options: { dir?: string } = {}
): Promise<CrashEnvelope | null> {
  const envelopes = await listCrashEnvelopes({ dir: options.dir, limit: 1 })
  return envelopes[0] ?? null
}
