import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'
import {
  hasAnyLiveSpareAgentChild,
  setSpareAgentsAllIdleHook
} from '../../native-chat/agent-session-wire/termination/structured-agent-session-spare-agents'

// Just after start, and again once the work deferred 15 seconds has loaded its code.
const TRIM_AFTER_MS = [5_000, 17_000]
const BUSY_RETRY_MS = 2_000
const IDLE_TRIM_DEBOUNCE_MS = 2_000
const IDLE_TRIM_COOLDOWN_MS = 8_000
const QUIET_CPU_SHARE = 0.2
const MIN_HEAP_GROWTH_BYTES = 6 * 1024 * 1024
const MIN_HEAP_SLACK_BYTES = 8 * 1024 * 1024

type LastResortGc = (options: { type: 'major'; flavor: 'last-resort' }) => void

let lastTrimAt = 0
let lastTrimmedHeapTotal = 0
let cachedGc: LastResortGc | null = null
let pendingIdleTrim: ReturnType<typeof setTimeout> | null = null

function resolveLastResortGc(): LastResortGc {
  if (cachedGc) {
    return cachedGc
  }
  setFlagsFromString('--expose-gc')
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: --expose-gc defines this global in every new context.
    cachedGc = runInNewContext('gc') as LastResortGc
  } finally {
    setFlagsFromString('--no-expose-gc')
  }
  return cachedGc
}

function heapNeedsCompaction(): boolean {
  if (lastTrimmedHeapTotal === 0) {
    return true
  }
  const { heapUsed, heapTotal } = process.memoryUsage()
  return (
    heapTotal > lastTrimmedHeapTotal + MIN_HEAP_GROWTH_BYTES ||
    heapTotal - heapUsed >= MIN_HEAP_SLACK_BYTES
  )
}

/** V8 keeps what starting up or streaming bursts left behind; only its last-resort collection returns it all. */
function collectEverything(): void {
  if (!heapNeedsCompaction()) {
    lastTrimAt = Date.now()
    return
  }
  lastTrimAt = Date.now()
  resolveLastResortGc()({ type: 'major', flavor: 'last-resort' })
  lastTrimmedHeapTotal = process.memoryUsage().heapTotal
}

/** Collecting pauses main for about a tenth of a second, so it waits for a quiet moment. */
function trimWhenQuiet(shouldSkip: () => boolean, since = process.cpuUsage()): void {
  setTimeout(() => {
    if (shouldSkip() || hasAnyLiveSpareAgentChild()) {
      return
    }
    const { user, system } = process.cpuUsage(since)
    if ((user + system) / 1000 > BUSY_RETRY_MS * QUIET_CPU_SHARE) {
      trimWhenQuiet(shouldSkip)
      return
    }
    collectEverything()
  }, BUSY_RETRY_MS).unref()
}

/** Coalesced quiet-time heap compaction after idle agents retire behind the fast window. */
export function scheduleIdleHeapTrim(shouldSkip: () => boolean = () => false): void {
  if (pendingIdleTrim || shouldSkip()) {
    return
  }
  const waitMs = Math.max(IDLE_TRIM_DEBOUNCE_MS, lastTrimAt + IDLE_TRIM_COOLDOWN_MS - Date.now())
  pendingIdleTrim = setTimeout(() => {
    pendingIdleTrim = null
    if (!shouldSkip()) {
      trimWhenQuiet(shouldSkip)
    }
  }, waitMs)
  pendingIdleTrim.unref?.()
}

export function trimHeapAfterStart(
  shouldSkip: () => boolean = () => false,
  trimAfterMs: readonly number[] = TRIM_AFTER_MS
): void {
  setSpareAgentsAllIdleHook(() => scheduleIdleHeapTrim(shouldSkip))
  for (const ms of trimAfterMs) {
    setTimeout(() => trimWhenQuiet(shouldSkip), Math.max(0, ms - BUSY_RETRY_MS)).unref()
  }
}
