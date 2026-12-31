import { createNonSecureContextUuid } from '../../../../src/shared/identifiers/non-secure-context-uuid'
import type {
  ThreadTriageEntry,
  TriageOutboxOp,
  TriageStorageAdapter,
  TriageUndoSnapshot
} from './thread-triage-types'

export const TRIAGE_STORAGE_VERSION = 1

export type StorageWriteResult = Readonly<{ ok: true }> | Readonly<{ ok: false; error: unknown }>

let sessionCounter = 0

export function createTriageSessionId(): string {
  sessionCounter = sessionCounter >= Number.MAX_SAFE_INTEGER ? 1 : sessionCounter + 1
  return `${sessionCounter.toString(36)}-${createNonSecureContextUuid()}`
}

export function assertThreadId(threadId: string): void {
  if (typeof threadId !== 'string' || threadId.length === 0) {
    throw new RangeError('threadId must be a non-empty string')
  }
}

export function assertFiniteTimestamp(now: number): void {
  if (!Number.isFinite(now)) {
    throw new RangeError('now must be a finite timestamp')
  }
}

export function resolveMaxUndo(value: number | undefined, fallback: number): number {
  const candidate = value ?? fallback
  return Number.isFinite(candidate) ? Math.max(0, Math.floor(candidate)) : fallback
}

export function parseOpSeq(id: string): number | null {
  const separator = id.lastIndexOf(':')
  if (separator === -1 || separator === id.length - 1) {
    return null
  }
  const seq = Number(id.slice(separator + 1))
  return Number.isSafeInteger(seq) && seq >= 0 && seq < Number.MAX_SAFE_INTEGER ? seq : null
}

export function compensatingOp(
  id: string,
  snapshot: TriageUndoSnapshot,
  timestamp: number
): TriageOutboxOp {
  const { threadId, previous, applied } = snapshot
  if (previous?.state === 'snoozed' && previous.snoozedUntil !== undefined) {
    if (previous.snoozedUntil <= timestamp) {
      return { id, threadId, action: 'unsnooze', timestamp }
    }
    return { id, threadId, action: 'snooze', snoozedUntil: previous.snoozedUntil, timestamp }
  }
  if (previous?.state === 'settled') {
    return { id, threadId, action: 'settle', timestamp }
  }
  return { id, threadId, action: applied === 'snooze' ? 'unsnooze' : 'restore', timestamp }
}

export function coalesceOutboxOps(ops: readonly TriageOutboxOp[]): TriageOutboxOp[] {
  const latest = new Map<string, { op: TriageOutboxOp; order: number }>()
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index]
    const existing = latest.get(op.threadId)
    if (!existing || op.timestamp >= existing.op.timestamp) {
      latest.set(op.threadId, { op, order: index })
    }
  }
  return Array.from(latest.values())
    .sort((left, right) => left.op.timestamp - right.op.timestamp || left.order - right.order)
    .map((item) => item.op)
}

export function entryFromOutboxOp(op: TriageOutboxOp): ThreadTriageEntry {
  if (op.action === 'snooze') {
    return {
      threadId: op.threadId,
      state: 'snoozed',
      snoozedUntil: op.snoozedUntil,
      updatedAt: op.timestamp
    }
  }
  return {
    threadId: op.threadId,
    state: op.action === 'settle' ? 'settled' : 'active',
    updatedAt: op.timestamp
  }
}

export function parseVersionedArray(raw: string | null, field: string): unknown[] {
  if (!raw) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return []
    }
    if (Reflect.get(parsed, 'version') !== TRIAGE_STORAGE_VERSION) {
      return []
    }
    const items: unknown = Reflect.get(parsed, field)
    return Array.isArray(items) ? items : []
  } catch {
    return []
  }
}

export function decodeTriageEntry(raw: unknown): ThreadTriageEntry | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const threadId: unknown = Reflect.get(raw, 'threadId')
  const state: unknown = Reflect.get(raw, 'state')
  const updatedAt: unknown = Reflect.get(raw, 'updatedAt')
  if (
    typeof threadId !== 'string' ||
    threadId.length === 0 ||
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt)
  ) {
    return null
  }
  if (state === 'active' || state === 'settled') {
    return { threadId, state, updatedAt }
  }
  if (state === 'snoozed') {
    const snoozedUntil: unknown = Reflect.get(raw, 'snoozedUntil')
    if (typeof snoozedUntil === 'number' && Number.isFinite(snoozedUntil)) {
      return { threadId, state, snoozedUntil, updatedAt }
    }
  }
  return null
}

export function decodeOutboxOp(raw: unknown): TriageOutboxOp | null {
  if (typeof raw !== 'object' || raw === null) {
    return null
  }
  const id: unknown = Reflect.get(raw, 'id')
  const threadId: unknown = Reflect.get(raw, 'threadId')
  const action: unknown = Reflect.get(raw, 'action')
  const timestamp: unknown = Reflect.get(raw, 'timestamp')
  if (
    typeof id !== 'string' ||
    id.length === 0 ||
    typeof threadId !== 'string' ||
    threadId.length === 0 ||
    typeof timestamp !== 'number' ||
    !Number.isFinite(timestamp)
  ) {
    return null
  }
  if (action === 'settle' || action === 'unsnooze' || action === 'restore') {
    return { id, threadId, action, timestamp }
  }
  if (action === 'snooze') {
    const snoozedUntil: unknown = Reflect.get(raw, 'snoozedUntil')
    if (typeof snoozedUntil === 'number' && Number.isFinite(snoozedUntil)) {
      return { id, threadId, action, snoozedUntil, timestamp }
    }
  }
  return null
}

export async function readStorageSafely(
  storage: TriageStorageAdapter | undefined,
  key: string
): Promise<string | null> {
  if (!storage) {
    return null
  }
  try {
    return await storage.getItem(key)
  } catch {
    return null
  }
}

export async function writeStorageSafely(
  storage: TriageStorageAdapter,
  key: string,
  value: string
): Promise<StorageWriteResult> {
  try {
    await storage.setItem(key, value)
    return { ok: true }
  } catch (error) {
    return { ok: false, error }
  }
}
