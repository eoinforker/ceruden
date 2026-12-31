// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import * as crypto from 'node:crypto'
import { MAX_ALLOWED_SHOULDER_AUDIT_ENTRIES, type ShoulderAuditRing } from './audit-ring'
import type { ShoulderRegistryOptions, ShoulderSession, SweptShoulderSession } from './types'

export const SHOULDER_TOKEN_BYTES = 18
export const SHOULDER_TOKEN_CHARS = 24
export const DEFAULT_SHOULDER_TTL_MS = 30 * 60 * 1000
export const MAX_SHOULDER_TTL_MS = 24 * 60 * 60 * 1000
export const MAX_SHOULDER_AUDIT_ENTRIES = 200
export const SHOULDER_ORPHAN_GRACE_MS = 15 * 60 * 1000

const MAX_ALLOWED_DURATION_MS = 7 * 24 * 60 * 60 * 1000

export type InternalSession = {
  readonly id: string
  readonly label: string
  readonly createdAt: number
  readonly expiresAt: number
  revokedAt: number | null
  disconnectedAt: number | null
  lastActivityAt: number
  readonly readDigest: Buffer
  readonly writeDigest: Buffer
  readonly readDigestHex: string
  readonly writeDigestHex: string
  readonly readTokenId: string
  readonly writeTokenId: string
  readonly ownedTargets: Set<string>
  readonly audit: ShoulderAuditRing
}

export type ResolvedRegistryConfig = {
  readonly maxTtlMs: number
  readonly defaultTtlMs: number
  readonly maxAuditEntries: number
  readonly orphanGraceMs: number
}

function assertFiniteRange(value: number, min: number, max: number, label: string): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} must be a finite number between ${min} and ${max}`)
  }
  return value
}

export function resolveRegistryConfig(options: ShoulderRegistryOptions): ResolvedRegistryConfig {
  const maxTtlMs = assertFiniteRange(
    options.maxTtlMs ?? MAX_SHOULDER_TTL_MS,
    1,
    MAX_ALLOWED_DURATION_MS,
    'maxTtlMs'
  )
  const rawDefaultTtl = options.defaultTtlMs ?? Math.min(DEFAULT_SHOULDER_TTL_MS, maxTtlMs)
  if (!Number.isFinite(rawDefaultTtl) || rawDefaultTtl <= 0) {
    throw new RangeError('defaultTtlMs must be a positive finite number')
  }
  const maxAuditEntries = Math.floor(
    assertFiniteRange(
      options.maxAuditEntries ?? MAX_SHOULDER_AUDIT_ENTRIES,
      1,
      MAX_ALLOWED_SHOULDER_AUDIT_ENTRIES,
      'maxAuditEntries'
    )
  )
  const orphanGraceMs = Math.floor(
    assertFiniteRange(
      options.orphanGraceMs ?? SHOULDER_ORPHAN_GRACE_MS,
      0,
      MAX_ALLOWED_DURATION_MS,
      'orphanGraceMs'
    )
  )
  return {
    maxTtlMs,
    defaultTtlMs: Math.min(rawDefaultTtl, maxTtlMs),
    maxAuditEntries,
    orphanGraceMs
  }
}

export function generateShoulderToken(): string {
  return crypto.randomBytes(SHOULDER_TOKEN_BYTES).toString('base64url')
}

export function digestShoulderToken(key: Buffer, token: string): Buffer {
  // Fixed 32-byte HMAC so timingSafeEqual never leaks token length differences.
  return crypto.createHmac('sha256', key).update(token, 'utf8').digest()
}

export function formatShoulderTokenId(digest: Buffer): string {
  return `tok_${digest.subarray(0, 4).toString('hex')}`
}

export function toPublicSession(record: InternalSession): ShoulderSession {
  return {
    id: record.id,
    label: record.label,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    revokedAt: record.revokedAt,
    disconnectedAt: record.disconnectedAt,
    lastActivityAt: record.lastActivityAt,
    ownedTargetIds: [...record.ownedTargets],
    auditCount: record.audit.count(),
    readTokenId: record.readTokenId,
    writeTokenId: record.writeTokenId
  }
}

export function sweepDeadlineOf(record: InternalSession, orphanGraceMs: number): number {
  let deadAt = record.expiresAt
  if (record.revokedAt !== null && record.revokedAt < deadAt) {
    deadAt = record.revokedAt
  }
  if (record.disconnectedAt !== null && record.disconnectedAt < deadAt) {
    deadAt = record.disconnectedAt
  }
  return deadAt + orphanGraceMs
}

export function isSessionLive(
  record: InternalSession,
  currentTime: number,
  orphanGraceMs: number
): boolean {
  if (record.revokedAt !== null || currentTime >= record.expiresAt) {
    return false
  }
  return record.disconnectedAt === null || currentTime < record.disconnectedAt + orphanGraceMs
}

export function invokeSessionHook(
  hook: ((entry: SweptShoulderSession) => void) | undefined,
  entry: SweptShoulderSession
): void {
  if (!hook) {
    return
  }
  try {
    hook(entry)
  } catch {
    // Isolate listener failures so remaining swept/disposed sessions still run.
  }
}
