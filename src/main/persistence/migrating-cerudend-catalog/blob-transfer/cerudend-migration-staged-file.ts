// Fsync staged appends, verify retried ranges, and commit digest-checked files by hard link.
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'

export const CERUDEND_MIGRATION_STAGING_DIRECTORY = '.cerudend-migration-staging'

/** Selects error codes such as cerudend_migration_<channel>_offset_invalid. */
export type CerudendMigrationStagingChannel = 'snapshot' | 'blob'

export type CerudendMigrationRequestIdentity = { migrationId: string; manifestSha256: string }

export type CerudendMigrationStagedContent = { sha256: string; byteLength: number }

export type CerudendMigrationStagedChunk = {
  channel: CerudendMigrationStagingChannel
  path: string
  offset: number
  bytes: Buffer
  byteLength: number
}

/** Retried ranges must match; returns staged size. */
export function appendCerudendMigrationStagedChunk(chunk: CerudendMigrationStagedChunk): number {
  const { channel, path, offset, bytes } = chunk
  const descriptorFd = openStagedFile(path)
  try {
    const size = statSync(path).size
    if (offset > size || offset + bytes.length > chunk.byteLength) {
      throw new Error(`cerudend_migration_${channel}_offset_invalid`)
    }
    if (offset < size) {
      if (offset + bytes.length > size) {
        throw new Error(`cerudend_migration_${channel}_offset_invalid`)
      }
      const existing = Buffer.alloc(bytes.length)
      const read = readSync(descriptorFd, existing, 0, existing.length, offset)
      if (read !== bytes.length || !existing.equals(bytes)) {
        throw new Error(`cerudend_migration_${channel}_retry_mismatch`)
      }
      return size
    }
    const written = writeSync(descriptorFd, bytes, 0, bytes.length, offset)
    if (written !== bytes.length) {
      throw new Error(`cerudend_migration_${channel}_write_incomplete`)
    }
    fsyncSync(descriptorFd)
    return size + bytes.length
  } finally {
    closeSync(descriptorFd)
  }
}

export function cerudendMigrationStagedFileSize(path: string, byteLength: number): number {
  try {
    return Math.min(statSync(path).size, byteLength)
  } catch {
    return 0
  }
}

export function cerudendMigrationFileMatches(
  path: string,
  expected: CerudendMigrationStagedContent
): boolean {
  try {
    const bytes = readFileSync(path)
    return (
      bytes.length === expected.byteLength &&
      createHash('sha256').update(bytes).digest('hex') === expected.sha256
    )
  } catch {
    return false
  }
}

export function inspectCerudendMigrationFinalFile(
  path: string | null,
  expected: CerudendMigrationStagedContent
): 'absent' | 'matching' | 'conflict' {
  if (!path || !existsSync(path)) {
    return 'absent'
  }
  return cerudendMigrationFileMatches(path, expected) ? 'matching' : 'conflict'
}

/** An identical final file makes a retried hard-link commit succeed; different bytes refuse. */
export function linkCerudendMigrationStagedFile(args: {
  stagedPath: string
  finalPath: string
  expected: CerudendMigrationStagedContent
  conflictError: string
}): void {
  if (inspectCerudendMigrationFinalFile(args.finalPath, args.expected) !== 'matching') {
    try {
      linkSync(args.stagedPath, args.finalPath)
    } catch (error) {
      const finalStatus = inspectCerudendMigrationFinalFile(args.finalPath, args.expected)
      if (finalStatus === 'conflict') {
        throw new Error(args.conflictError)
      }
      if (finalStatus !== 'matching') {
        throw error
      }
    }
  }
  rmSync(args.stagedPath, { force: true })
}

export function cerudendMigrationStagingDirectory(
  root: string,
  manifest: CerudendMigrationManifest
): string {
  return join(root, CERUDEND_MIGRATION_STAGING_DIRECTORY, cerudendMigrationStagingKey(manifest))
}

export function ensureCerudendMigrationDirectory(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
}

export function removeCerudendMigrationStagingDirectory(
  root: string,
  manifest: CerudendMigrationManifest
): void {
  rmSync(cerudendMigrationStagingDirectory(root, manifest), { recursive: true, force: true })
  syncDirectoryDurablySync(join(root, CERUDEND_MIGRATION_STAGING_DIRECTORY))
}

export function pruneCerudendMigrationStagingDirectories(
  root: string,
  stagedManifests: readonly CerudendMigrationManifest[]
): void {
  pruneCerudendMigrationKeyedDirectories(
    join(root, CERUDEND_MIGRATION_STAGING_DIRECTORY),
    stagedManifests
  )
}

export function pruneCerudendMigrationKeyedDirectories(
  parent: string,
  retainedMigrations: readonly CerudendMigrationRequestIdentity[]
): void {
  const retained = new Set(retainedMigrations.map(cerudendMigrationStagingKey))
  let entries: string[]
  try {
    entries = readdirSync(parent)
  } catch {
    return
  }
  for (const entry of entries) {
    if (/^[a-f0-9]{32}$/.test(entry) && !retained.has(entry)) {
      rmSync(join(parent, entry), { recursive: true, force: true })
    }
  }
}

/** Refuse through the channel's error if its staged manifest does not match. */
export function requireStagedCerudendMigrationManifest(
  staged: CerudendMigrationManifest | null,
  request: CerudendMigrationRequestIdentity,
  notStagedError: string
): CerudendMigrationManifest {
  if (
    !staged ||
    staged.migrationId !== request.migrationId ||
    staged.manifestSha256 !== request.manifestSha256
  ) {
    throw new Error(notStagedError)
  }
  return staged
}

export function cerudendMigrationStagingKey(manifest: CerudendMigrationRequestIdentity): string {
  return createHash('sha256')
    .update(`${manifest.migrationId}\0${manifest.manifestSha256}`)
    .digest('hex')
    .slice(0, 32)
}

function openStagedFile(path: string): number {
  try {
    return openSync(path, 'r+')
  } catch {
    try {
      return openSync(path, 'wx+', 0o600)
    } catch {
      return openSync(path, 'r+')
    }
  }
}
