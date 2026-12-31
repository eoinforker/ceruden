import {
  coalesceOutboxOps,
  decodeOutboxOp,
  decodeTriageEntry,
  entryFromOutboxOp,
  parseOpSeq,
  parseVersionedArray,
  type StorageWriteResult
} from './thread-triage-codec'
import type {
  ThreadTriageEntry,
  ThreadTriageState,
  ThreadTriageWakeSignal,
  TriageDrainResult,
  TriageOutboxOp
} from './thread-triage-types'

export type WriteQueue = Readonly<{
  enqueue: <T>(task: () => Promise<T>) => Promise<T>
  isPending: () => boolean
  idle: () => Promise<void>
}>

export function createWriteQueue(): WriteQueue {
  let pending = 0
  let tail: Promise<void> = Promise.resolve()
  return {
    enqueue: <T>(task: () => Promise<T>): Promise<T> => {
      pending += 1
      const wrapped = async (): Promise<T> => {
        try {
          return await task()
        } finally {
          pending -= 1
        }
      }
      const run = tail.then(wrapped, wrapped)
      tail = run.then(
        () => undefined,
        () => undefined
      )
      return run
    },
    isPending: () => pending > 0,
    idle: () => tail
  }
}

export function trimSetToLimit(set: Set<string>, limit: number): void {
  while (set.size > limit) {
    const oldest = set.values().next().value
    if (oldest === undefined) {
      break
    }
    set.delete(oldest)
  }
}

export type HydrateMergeInput = Readonly<{
  rawState: string | null
  rawOutbox: string | null
  entries: Map<string, ThreadTriageEntry>
  outbox: readonly TriageOutboxOp[]
  ackedOpIds: ReadonlySet<string>
  ackedAtByThread: ReadonlyMap<string, number>
  opSeq: number
}>

export type HydrateMergeResult = Readonly<{
  outbox: TriageOutboxOp[]
  opSeq: number
  droppedStale: boolean
}>

export function mergeHydratedTriage(input: HydrateMergeInput): HydrateMergeResult {
  const { rawState, rawOutbox, entries, ackedOpIds, ackedAtByThread } = input
  for (const item of parseVersionedArray(rawState, 'entries')) {
    const entry = decodeTriageEntry(item)
    const current = entry ? entries.get(entry.threadId) : undefined
    if (entry && (!current || entry.updatedAt > current.updatedAt)) {
      entries.set(entry.threadId, entry)
    }
  }
  const loadedOps: TriageOutboxOp[] = []
  let opSeq = input.opSeq
  let droppedStale = false
  for (const item of parseVersionedArray(rawOutbox, 'ops')) {
    const op = decodeOutboxOp(item)
    if (!op) {
      continue
    }
    const seq = parseOpSeq(op.id)
    if (seq !== null && seq > opSeq) {
      opSeq = seq
    }
    const ackedAt = ackedAtByThread.get(op.threadId)
    if (ackedOpIds.has(op.id) || (ackedAt !== undefined && op.timestamp <= ackedAt)) {
      continue
    }
    const current = entries.get(op.threadId)
    if (current && op.timestamp < current.updatedAt) {
      droppedStale = true
      continue
    }
    loadedOps.push(op)
  }
  const outbox = coalesceOutboxOps([...loadedOps, ...input.outbox])
  // Re-apply pending outbox ops so clearing the state cache retains unsynced local triage.
  for (const op of outbox) {
    const current = entries.get(op.threadId)
    if (!current || op.timestamp >= current.updatedAt) {
      entries.set(op.threadId, entryFromOutboxOp(op))
    }
  }
  return { outbox, opSeq, droppedStale }
}

export function buildDrainResult(
  acknowledged: readonly TriageOutboxOp[],
  remaining: readonly TriageOutboxOp[],
  failed: boolean,
  error: unknown,
  persistResult: StorageWriteResult | null
): TriageDrainResult {
  const result: {
    acknowledged: readonly TriageOutboxOp[]
    remaining: readonly TriageOutboxOp[]
    error?: unknown
    persistError?: unknown
  } = { acknowledged, remaining }
  if (failed) {
    result.error = error
  }
  if (persistResult && !persistResult.ok) {
    result.persistError = persistResult.error
  }
  return result
}

export function resolveThreadTriageState(
  entry: ThreadTriageEntry | undefined,
  shouldWake: (
    candidate: ThreadTriageEntry | null | undefined,
    signal: ThreadTriageWakeSignal
  ) => boolean,
  now?: number,
  signal?: ThreadTriageWakeSignal
): ThreadTriageState {
  if (!entry) {
    return 'active'
  }
  if (
    entry.state === 'snoozed' &&
    ((now !== undefined && entry.snoozedUntil !== undefined && now >= entry.snoozedUntil) ||
      (signal !== undefined && shouldWake(entry, signal)))
  ) {
    return 'active'
  }
  return entry.state
}
