import type { JournalSqlReaderOperation } from './journal-sql-reader-protocol'
import type { ReaderSlot } from './journal-sql-reader-slot'

// Release ~41 MB reader isolates promptly once quiet; fast reads reuse one warm slot while active.
export const MIN_WARM_JOURNAL_SQL_READERS = 1
export const IDLE_BURST_READER_TTL_MS = 1_200
export const IDLE_WARM_READER_TTL_MS = 4_000
const BURST_READER_QUEUE_THRESHOLD = 4
const MAX_ORDINARY_READERS = 2

export function isSlowJournalReaderOperation(operation: JournalSqlReaderOperation): boolean {
  const kind = operation.kind
  return (
    kind === 'domain-history' ||
    kind === 'legacy-compare' ||
    kind === 'legacy-proof' ||
    kind === 'conversion-prepare' ||
    kind === 'conversion-page' ||
    (kind === 'point' && operation.request.operation.kind === 'find-texts')
  )
}

export function hasSlowPendingRead(
  conversions: number,
  pending: Iterable<{ operation: JournalSqlReaderOperation }>
): boolean {
  if (conversions > 0) {
    return true
  }
  for (const entry of pending) {
    if (isSlowJournalReaderOperation(entry.operation)) {
      return true
    }
  }
  return false
}

export function shouldSpawnJournalReaderSlot(input: {
  slot: ReaderSlot | undefined
  slotCount: number
  maxReaders: number
  forFork: boolean
  shareWatchReader: boolean
  loading: boolean
}): boolean {
  const { slot, slotCount, maxReaders, forFork, shareWatchReader, loading } = input
  const congested =
    !!slot &&
    (forFork
      ? slot.pendingCount > 0
      : !shareWatchReader &&
        !loading &&
        (slot.hasSlowRead || slot.pendingCount >= BURST_READER_QUEUE_THRESHOLD))
  const cap =
    forFork || (slot !== undefined && slot.pendingCount >= BURST_READER_QUEUE_THRESHOLD * 2)
      ? maxReaders
      : MAX_ORDINARY_READERS
  return (!slot || congested) && slotCount < cap
}

/** A busy second reader must not keep the third and fourth readers alive. */
export class JournalSqlReaderIdleShrink {
  private readonly burstUntil = new WeakMap<ReaderSlot, number>()
  private warmUntil = 0
  private scheduledAt = 0
  private timer: NodeJS.Timeout | undefined

  constructor(
    private readonly slots: readonly ReaderSlot[],
    private readonly tryRetire: (index: number, fullyIdle: boolean) => void
  ) {}

  onSlotUsed(slot: ReaderSlot): void {
    const now = performance.now()
    const deadline = now + IDLE_BURST_READER_TTL_MS
    this.burstUntil.set(slot, deadline)
    this.warmUntil = now + IDLE_WARM_READER_TTL_MS
    this.schedule(this.slots.length > MIN_WARM_JOURNAL_SQL_READERS ? deadline : this.warmUntil)
  }

  clear(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }

  private schedule(at: number): void {
    if (this.timer && this.scheduledAt <= at) {
      return
    }
    this.clear()
    this.scheduledAt = at
    this.timer = setTimeout(() => this.shrink(), Math.ceil(at - performance.now()))
    this.timer.unref()
  }

  private shrink(): void {
    this.timer = undefined
    const now = performance.now()
    const fullyIdle = now >= this.warmUntil
    const keep = fullyIdle ? 0 : MIN_WARM_JOURNAL_SQL_READERS
    let next = this.warmUntil
    for (let index = this.slots.length - 1; index >= 0 && this.slots.length > keep; index--) {
      const deadline = this.burstUntil.get(this.slots[index]!) ?? 0
      if (!fullyIdle && deadline > now) {
        next = Math.min(next, deadline)
      } else {
        this.tryRetire(index, fullyIdle)
      }
    }
    if (this.slots.length === 0) {
      return
    }
    // Retry busy and reserved slots even when no new requests arrive.
    if (fullyIdle) {
      this.schedule(now + IDLE_BURST_READER_TTL_MS)
    } else if (this.slots.length > keep) {
      this.schedule(Math.min(next, now + IDLE_BURST_READER_TTL_MS))
    } else {
      this.schedule(this.warmUntil)
    }
  }
}

export type ReplacedReaderTotals = {
  receivedBytes: number
  consumedBytes: number
  creditWaitsExpired: number
}

export function retireJournalReaderSlot(
  slots: ReaderSlot[],
  index: number,
  replaced: ReplacedReaderTotals,
  retiring: Set<Promise<void>>,
  onSettled?: () => void
): void {
  const [retired] = slots.splice(index, 1)
  const stats = retired!.admissionStats()
  replaced.receivedBytes += stats.receivedBytes
  replaced.consumedBytes += stats.consumedBytes
  replaced.creditWaitsExpired += stats.creditWaitsExpired
  const closed = retired!.close().finally(() => {
    retiring.delete(closed)
    onSettled?.()
  })
  retiring.add(closed)
}

export function aggregateJournalReaderRetention(
  slots: readonly ReaderSlot[],
  replaced: ReplacedReaderTotals,
  outstandingBytes: number
) {
  const total = {
    inFlight: 0,
    unconsumed: 0,
    waiting: 0,
    oldestWaitMs: 0,
    ...replaced,
    outstandingBytes
  }
  for (const slot of slots) {
    const stats = slot.admissionStats()
    total.inFlight += stats.inFlight
    total.unconsumed += stats.unconsumed
    total.waiting += stats.waiting
    total.oldestWaitMs = Math.max(total.oldestWaitMs, stats.oldestWaitMs)
    total.receivedBytes += stats.receivedBytes
    total.consumedBytes += stats.consumedBytes
    total.creditWaitsExpired += stats.creditWaitsExpired
    total.outstandingBytes += stats.unreleasedBytes
  }
  return total
}
