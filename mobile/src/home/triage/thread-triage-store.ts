import { resolveSnoozeUntil } from './thread-snooze-schedule'
import {
  assertFiniteTimestamp,
  assertThreadId,
  coalesceOutboxOps,
  compensatingOp,
  createTriageSessionId,
  entryFromOutboxOp,
  readStorageSafely,
  resolveMaxUndo,
  TRIAGE_STORAGE_VERSION,
  writeStorageSafely,
  type StorageWriteResult
} from './thread-triage-codec'
import {
  buildDrainResult,
  createWriteQueue,
  mergeHydratedTriage,
  resolveThreadTriageState,
  trimSetToLimit
} from './thread-triage-hydration'
import type {
  ThreadTriageEntry,
  ThreadTriageStore,
  ThreadTriageStoreOptions,
  ThreadTriageWakeSignal,
  TriageDrainResult,
  TriageMutationAction,
  TriageOutboxOp,
  TriageOutboxSender,
  TriageUndoSnapshot
} from './thread-triage-types'

export { resolveSnoozeUntil }

export const DEFAULT_TRIAGE_STATE_KEY = 'ceruden:threadTriageState:v1'
export const DEFAULT_TRIAGE_OUTBOX_KEY = 'ceruden:threadTriageOutbox:v1'
export const DEFAULT_MAX_UNDO = 20

const MAX_ACKED_OP_IDS = 1_000

export function shouldWakeEarly(
  entry: ThreadTriageEntry | null | undefined,
  signal: ThreadTriageWakeSignal
): boolean {
  return entry?.state === 'snoozed' && (signal.pendingApproval === true || signal.hasError === true)
}

export function createThreadTriageStore(options: ThreadTriageStoreOptions = {}): ThreadTriageStore {
  const {
    storage,
    outboxStorage = storage,
    stateKey = DEFAULT_TRIAGE_STATE_KEY,
    outboxKey = DEFAULT_TRIAGE_OUTBOX_KEY,
    timeOptions: defaultTimeOptions
  } = options
  const maxUndo = resolveMaxUndo(options.maxUndo, DEFAULT_MAX_UNDO)
  const entries = new Map<string, ThreadTriageEntry>()
  const undoStack: TriageUndoSnapshot[] = []
  const ackedOpIds = new Set<string>()
  const ackedAtByThread = new Map<string, number>()
  const writes = createWriteQueue()
  let outbox: TriageOutboxOp[] = []
  let sessionId = createTriageSessionId()
  let opSeq = 0
  let outboxRevision = 0
  let persistedOutboxRevision = 0
  let inFlightDrain: Promise<TriageDrainResult> | null = null
  let inFlightHydrate: Promise<void> | null = null

  const nextId = (threadId: string, timestamp: number): string => {
    if (opSeq >= Number.MAX_SAFE_INTEGER) {
      sessionId = createTriageSessionId()
      opSeq = 0
    }
    opSeq += 1
    return `${threadId}:${sessionId}:${timestamp}:${opSeq}`
  }

  const recordAcked = (op: TriageOutboxOp): void => {
    ackedOpIds.add(op.id)
    const previous = ackedAtByThread.get(op.threadId)
    if (previous === undefined || op.timestamp > previous) {
      ackedAtByThread.set(op.threadId, op.timestamp)
    }
    if (inFlightHydrate === null) {
      trimSetToLimit(ackedOpIds, MAX_ACKED_OP_IDS)
    }
  }

  const writeOutboxNow = async (): Promise<StorageWriteResult> => {
    if (!outboxStorage) {
      persistedOutboxRevision = outboxRevision
      return { ok: true }
    }
    const revision = outboxRevision
    const payload = JSON.stringify({ version: TRIAGE_STORAGE_VERSION, ops: outbox })
    const result = await writeStorageSafely(outboxStorage, outboxKey, payload)
    if (result.ok && persistedOutboxRevision < revision) {
      persistedOutboxRevision = revision
    }
    return result
  }

  const persist = (): Promise<void> =>
    writes.enqueue(async () => {
      // Persist durable outbox before state cache so a failing cache never drops unsynced ops.
      await writeOutboxNow()
      if (!storage) {
        return
      }
      const payload = JSON.stringify({
        version: TRIAGE_STORAGE_VERSION,
        entries: Array.from(entries.values())
      })
      await writeStorageSafely(storage, stateKey, payload)
    })

  const clampTimestamp = (threadId: string, now: number): number => {
    const prevEntry = entries.get(threadId)
    const prevOp = outbox.find((item) => item.threadId === threadId)
    const prevAcked = ackedAtByThread.get(threadId)
    return Math.max(
      now,
      prevEntry?.updatedAt ?? Number.NEGATIVE_INFINITY,
      prevOp?.timestamp ?? Number.NEGATIVE_INFINITY,
      prevAcked ?? Number.NEGATIVE_INFINITY
    )
  }

  const applyMutation = (
    threadId: string,
    applied: TriageMutationAction,
    entry: ThreadTriageEntry,
    op: TriageOutboxOp,
    timestamp: number
  ): ThreadTriageEntry => {
    const previous = entries.get(threadId) ?? null
    entries.set(threadId, entry)
    if (maxUndo > 0) {
      undoStack.push({ threadId, previous, applied, timestamp })
      if (undoStack.length > maxUndo) {
        undoStack.shift()
      }
    }
    outbox = coalesceOutboxOps([...outbox, op])
    outboxRevision += 1
    return entry
  }

  const setSimple = (
    threadId: string,
    action: 'settle' | 'unsnooze' | 'restore',
    state: 'settled' | 'active',
    now: number
  ): ThreadTriageEntry => {
    assertThreadId(threadId)
    assertFiniteTimestamp(now)
    const timestamp = clampTimestamp(threadId, now)
    return applyMutation(
      threadId,
      action,
      { threadId, state, updatedAt: timestamp },
      { id: nextId(threadId, timestamp), threadId, action, timestamp },
      timestamp
    )
  }

  const undo = (now: number): ThreadTriageEntry | null => {
    assertFiniteTimestamp(now)
    const snapshot = undoStack.pop()
    if (!snapshot) {
      return null
    }
    const timestamp = clampTimestamp(snapshot.threadId, now)
    const op = compensatingOp(nextId(snapshot.threadId, timestamp), snapshot, timestamp)
    const restored = entryFromOutboxOp(op)
    entries.set(snapshot.threadId, restored)
    outbox = coalesceOutboxOps([...outbox, op])
    outboxRevision += 1
    return restored
  }

  const runDrain = async (sender: TriageOutboxSender): Promise<TriageDrainResult> => {
    const acknowledged: TriageOutboxOp[] = []
    let failed = false
    let error: unknown
    for (const op of outbox.slice()) {
      if (!outbox.some((item) => item.id === op.id)) {
        continue
      }
      try {
        await sender(op)
        acknowledged.push(op)
        recordAcked(op)
        // Match by exact id so a newer mutation queued for the same thread mid-flight survives.
        const index = outbox.findIndex((item) => item.id === op.id)
        if (index !== -1) {
          outbox.splice(index, 1)
          outboxRevision += 1
        }
      } catch (cause) {
        failed = true
        error = cause
        break
      }
    }
    const outboxDirty = outboxRevision !== persistedOutboxRevision
    const persistResult =
      (acknowledged.length > 0 || outboxDirty) && outboxStorage
        ? await writes.enqueue(writeOutboxNow)
        : null
    return buildDrainResult(acknowledged, [...outbox], failed, error, persistResult)
  }

  const runHydrate = async (): Promise<void> => {
    while (inFlightDrain !== null || writes.isPending()) {
      if (inFlightDrain !== null) {
        await inFlightDrain
      } else {
        await writes.idle()
      }
    }
    const [rawState, rawOutbox] = await Promise.all([
      readStorageSafely(storage, stateKey),
      readStorageSafely(outboxStorage, outboxKey)
    ])
    const merged = mergeHydratedTriage({
      rawState,
      rawOutbox,
      entries,
      outbox,
      ackedOpIds,
      ackedAtByThread,
      opSeq
    })
    outbox = merged.outbox
    opSeq = merged.opSeq
    if (merged.droppedStale) {
      outboxRevision += 1
    }
  }

  return {
    settle: (threadId, now) => setSimple(threadId, 'settle', 'settled', now),
    snooze: (threadId, preset, now, customMs, callOptions) => {
      assertThreadId(threadId)
      assertFiniteTimestamp(now)
      const timeOptions = callOptions
        ? { ...defaultTimeOptions, ...callOptions }
        : defaultTimeOptions
      const snoozedUntil = resolveSnoozeUntil(preset, now, customMs, timeOptions)
      const timestamp = clampTimestamp(threadId, now)
      return applyMutation(
        threadId,
        'snooze',
        { threadId, state: 'snoozed', snoozedUntil, updatedAt: timestamp },
        { id: nextId(threadId, timestamp), threadId, action: 'snooze', snoozedUntil, timestamp },
        timestamp
      )
    },
    unsnooze: (threadId, now) => setSimple(threadId, 'unsnooze', 'active', now),
    restore: (threadId, now) => setSimple(threadId, 'restore', 'active', now),
    undo,
    getEntry: (threadId) => entries.get(threadId) ?? null,
    getState: (threadId, now, signal) =>
      resolveThreadTriageState(entries.get(threadId), shouldWakeEarly, now, signal),
    listEntries: () => Array.from(entries.values()),
    getOutbox: () => [...outbox],
    getUndoStack: () => [...undoStack],
    drain: (sender) => {
      inFlightDrain ??= runDrain(sender).finally(() => {
        inFlightDrain = null
      })
      return inFlightDrain
    },
    hydrate: () => {
      inFlightHydrate ??= runHydrate().finally(() => {
        inFlightHydrate = null
        trimSetToLimit(ackedOpIds, MAX_ACKED_OP_IDS)
      })
      return inFlightHydrate
    },
    persist
  }
}
