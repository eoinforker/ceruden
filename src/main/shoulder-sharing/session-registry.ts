// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import * as crypto from 'node:crypto'
import { createShoulderAuditRing } from './audit-ring'
import {
  DEFAULT_SHOULDER_TTL_MS,
  digestShoulderToken,
  formatShoulderTokenId,
  generateShoulderToken,
  invokeSessionHook,
  isSessionLive,
  MAX_SHOULDER_AUDIT_ENTRIES,
  MAX_SHOULDER_TTL_MS,
  resolveRegistryConfig,
  SHOULDER_ORPHAN_GRACE_MS,
  SHOULDER_TOKEN_BYTES,
  SHOULDER_TOKEN_CHARS,
  sweepDeadlineOf,
  toPublicSession,
  type InternalSession
} from './session-records'
import type {
  CreateShoulderSessionOptions,
  ResolvedShoulderSession,
  ShoulderAuditEntry,
  ShoulderAuditInput,
  ShoulderRegistryOptions,
  ShoulderSessionGrant,
  ShoulderSessionRegistry,
  ShoulderShareRole,
  SweptShoulderSession
} from './types'

export {
  DEFAULT_SHOULDER_TTL_MS,
  MAX_SHOULDER_AUDIT_ENTRIES,
  MAX_SHOULDER_TTL_MS,
  SHOULDER_ORPHAN_GRACE_MS,
  SHOULDER_TOKEN_BYTES
}

const MAX_TIMEOUT_DELAY_MS = 2_147_483_647

export function createShoulderSessionRegistry(
  options: ShoulderRegistryOptions = {}
): ShoulderSessionRegistry {
  const { maxTtlMs, defaultTtlMs, maxAuditEntries, orphanGraceMs } = resolveRegistryConfig(options)
  const now = options.now ?? (() => Date.now())
  const { onOrphanSwept, onSessionDisposed } = options

  const hmacKey = crypto.randomBytes(32)
  const sessions = new Map<string, InternalSession>()
  const tokenDigests = new Set<string>()
  let sweepTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  const isKnownToken = (candidate: string): boolean =>
    candidate.length === SHOULDER_TOKEN_CHARS &&
    tokenDigests.size > 0 &&
    tokenDigests.has(digestShoulderToken(hmacKey, candidate).toString('hex'))

  const clearSweepTimer = (): void => {
    if (sweepTimer !== undefined) {
      clearTimeout(sweepTimer)
      sweepTimer = undefined
    }
  }

  const scheduleNextSweep = (): void => {
    clearSweepTimer()
    if (disposed || sessions.size === 0) {
      return
    }
    let earliest = Number.POSITIVE_INFINITY
    for (const record of sessions.values()) {
      earliest = Math.min(earliest, sweepDeadlineOf(record, orphanGraceMs))
    }
    if (!Number.isFinite(earliest)) {
      return
    }
    const delay = Math.min(Math.max(0, earliest - now()), MAX_TIMEOUT_DELAY_MS)
    sweepTimer = setTimeout(() => {
      sweepTimer = undefined
      if (!disposed) {
        sweepOrphans()
      }
    }, delay)
    sweepTimer.unref?.()
  }

  const sweepOrphans = (): readonly SweptShoulderSession[] => {
    const currentTime = now()
    const swept: SweptShoulderSession[] = []
    for (const [id, record] of sessions.entries()) {
      if (currentTime >= sweepDeadlineOf(record, orphanGraceMs)) {
        sessions.delete(id)
        tokenDigests.delete(record.readDigestHex)
        tokenDigests.delete(record.writeDigestHex)
        swept.push({ sessionId: id, ownedTargetIds: [...record.ownedTargets] })
      }
    }
    scheduleNextSweep()
    for (const entry of swept) {
      invokeSessionHook(onOrphanSwept, entry)
    }
    return swept
  }

  const createSession = (
    createOptions: CreateShoulderSessionOptions = {}
  ): ShoulderSessionGrant => {
    if (disposed) {
      throw new Error('Shoulder session registry has been disposed')
    }
    const requestedTtl = createOptions.ttlMs ?? defaultTtlMs
    if (!Number.isFinite(requestedTtl) || requestedTtl <= 0) {
      throw new RangeError('Share session TTL must be a positive finite number')
    }
    const createdAt = now()
    const readToken = generateShoulderToken()
    let writeToken = generateShoulderToken()
    while (writeToken === readToken) {
      writeToken = generateShoulderToken()
    }
    const readDigest = digestShoulderToken(hmacKey, readToken)
    const writeDigest = digestShoulderToken(hmacKey, writeToken)
    const readDigestHex = readDigest.toString('hex')
    const writeDigestHex = writeDigest.toString('hex')
    const record: InternalSession = {
      id: crypto.randomUUID(),
      label: createOptions.label?.trim() || 'Shared session',
      createdAt,
      expiresAt: createdAt + Math.min(requestedTtl, maxTtlMs),
      revokedAt: null,
      disconnectedAt: null,
      lastActivityAt: createdAt,
      readDigest,
      writeDigest,
      readDigestHex,
      writeDigestHex,
      readTokenId: formatShoulderTokenId(readDigest),
      writeTokenId: formatShoulderTokenId(writeDigest),
      ownedTargets: new Set(createOptions.initialOwnedTargetIds ?? []),
      audit: createShoulderAuditRing(maxAuditEntries, isKnownToken)
    }
    sessions.set(record.id, record)
    tokenDigests.add(readDigestHex)
    tokenDigests.add(writeDigestHex)
    scheduleNextSweep()
    return { session: toPublicSession(record), readToken, writeToken }
  }

  const verifyToken = (token: string): ResolvedShoulderSession | null => {
    if (disposed || typeof token !== 'string' || token.length === 0) {
      return null
    }
    const currentTime = now()
    const candidateDigest = digestShoulderToken(hmacKey, token)
    let matchedRecord: InternalSession | null = null
    let matchedRole: ShoulderShareRole | null = null
    // Scan every entry without short-circuiting so map position never leaks timing.
    for (const record of sessions.values()) {
      const readMatch = crypto.timingSafeEqual(candidateDigest, record.readDigest)
      const writeMatch = crypto.timingSafeEqual(candidateDigest, record.writeDigest)
      if (!isSessionLive(record, currentTime, orphanGraceMs) || matchedRecord !== null) {
        continue
      }
      if (writeMatch) {
        matchedRecord = record
        matchedRole = 'write'
      } else if (readMatch) {
        matchedRecord = record
        matchedRole = 'read'
      }
    }
    if (matchedRecord === null || matchedRole === null) {
      return null
    }
    const wasDisconnected = matchedRecord.disconnectedAt !== null
    matchedRecord.lastActivityAt = currentTime
    matchedRecord.disconnectedAt = null
    if (wasDisconnected) {
      scheduleNextSweep()
    }
    const tokenId = matchedRole === 'write' ? matchedRecord.writeTokenId : matchedRecord.readTokenId
    return { session: toPublicSession(matchedRecord), role: matchedRole, tokenId }
  }

  return {
    createSession,
    verifyToken,
    getSession: (sessionId) => {
      const record = sessions.get(sessionId)
      return record ? toPublicSession(record) : null
    },
    revoke: (sessionId) => {
      const record = sessions.get(sessionId)
      if (!record || record.revokedAt !== null) {
        return false
      }
      record.revokedAt = now()
      scheduleNextSweep()
      return true
    },
    markDisconnected: (sessionId) => {
      const record = sessions.get(sessionId)
      if (
        !record ||
        !isSessionLive(record, now(), orphanGraceMs) ||
        record.disconnectedAt !== null
      ) {
        return false
      }
      record.disconnectedAt = now()
      scheduleNextSweep()
      return true
    },
    registerOwnedTarget: (sessionId, targetId) => {
      const record = sessions.get(sessionId)
      if (!record || !isSessionLive(record, now(), orphanGraceMs) || targetId.length === 0) {
        return false
      }
      record.ownedTargets.add(targetId)
      return true
    },
    isOwnedTarget: (sessionId, targetId) =>
      sessions.get(sessionId)?.ownedTargets.has(targetId) === true,
    unregisterOwnedTarget: (sessionId, targetId) =>
      sessions.get(sessionId)?.ownedTargets.delete(targetId) === true,
    recordAudit: (sessionId: string, input: ShoulderAuditInput): ShoulderAuditEntry | null => {
      const record = sessions.get(sessionId)
      return record ? record.audit.push(input, new Date(now()).toISOString()) : null
    },
    getAuditLog: (sessionId) => sessions.get(sessionId)?.audit.entries() ?? [],
    sweepOrphans,
    size: () => sessions.size,
    dispose: () => {
      if (disposed) {
        return
      }
      disposed = true
      clearSweepTimer()
      const remaining: SweptShoulderSession[] = []
      for (const [id, record] of sessions.entries()) {
        if (record.ownedTargets.size > 0) {
          remaining.push({ sessionId: id, ownedTargetIds: [...record.ownedTargets] })
        }
      }
      sessions.clear()
      tokenDigests.clear()
      for (const entry of remaining) {
        invokeSessionHook(onSessionDisposed, entry)
      }
    }
  }
}
