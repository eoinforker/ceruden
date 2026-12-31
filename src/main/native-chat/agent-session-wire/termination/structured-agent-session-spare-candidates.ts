import { DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES } from '../../../../shared/native-chat/settings/native-chat-idle-stop'

export const SPARE_AGENT_IDLE_MS = 5_000
/** Even an open chat retires its idle child process after this long with no activity; harmonized above fast-window's 12 s re-warm cooldown. */
export const VIEWED_IDLE_AGENT_MS = 12_500
/** Keep at most two unviewed idle agents warm during rapid thread creation so opening many threads never piles up ~50 MB processes while two-chat handovers stay intact. */
export const MAX_UNVIEWED_IDLE_AGENTS = 2
export const MIN_RECHECK_MS = 250

export type SpareAgentReads = {
  sessions: Iterable<readonly [string, { child?: { phase: string } | null }]> & {
    lastActivityAt: (sessionId: string) => number | undefined
  }
  now: () => number
  viewed?: (sessionId: string) => boolean
  mayWakeItself?: (sessionId: string) => boolean
  hasOpenDispatch: (sessionId: string) => boolean
  childWorkOpen: (sessionId: string) => boolean
}
export type IdleWindow = (sessionId: string) => number | null

function idleStopThresholdMs(
  id: string,
  reads: SpareAgentReads,
  idleWindow: IdleWindow
): number | null {
  const window = idleWindow(id)
  if (
    window === null ||
    window > DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES * 60_000 ||
    reads.mayWakeItself?.(id) ||
    reads.childWorkOpen(id) ||
    reads.hasOpenDispatch(id)
  ) {
    return null
  }
  return reads.viewed?.(id) ? VIEWED_IDLE_AGENT_MS : SPARE_AGENT_IDLE_MS
}

type SpareCandidate = { id: string; at: number; threshold: number }

export function collectDueSpareAgents(
  reads: SpareAgentReads,
  idleWindow: IdleWindow
): { id: string; at: number; requiredIdleMs: number }[] {
  const due: { id: string; at: number; requiredIdleMs: number }[] = []
  const unviewedIdle: SpareCandidate[] = []
  const now = reads.now()
  for (const [id, { child }] of reads.sessions) {
    if (!child || child.phase === 'starting') {
      continue
    }
    const threshold = idleStopThresholdMs(id, reads, idleWindow)
    if (threshold === null) {
      continue
    }
    const at = reads.sessions.lastActivityAt(id) ?? now
    if (reads.viewed?.(id)) {
      if (now - at >= threshold) {
        due.push({ id, at, requiredIdleMs: threshold })
      }
    } else {
      unviewedIdle.push({ id, at, threshold })
    }
  }
  unviewedIdle.sort((a, b) => b.at - a.at)
  for (const [index, entry] of unviewedIdle.entries()) {
    if (now - entry.at >= entry.threshold) {
      due.push({ id: entry.id, at: entry.at, requiredIdleMs: entry.threshold })
    } else if (index >= MAX_UNVIEWED_IDLE_AGENTS) {
      due.push({ id: entry.id, at: entry.at, requiredIdleMs: 0 })
    }
  }
  return due.sort((a, b) => b.at - a.at)
}

/** Idle agents past their threshold or exceeding MAX_UNVIEWED_IDLE_AGENTS. */
export function spareAgents(reads: SpareAgentReads, idleWindow: IdleWindow): string[] {
  return collectDueSpareAgents(reads, idleWindow).map(({ id }) => id)
}

export function collectDueChildlessConversations(
  reads: SpareAgentReads,
  unclosable: ReadonlyMap<string, number>
): { id: string; at: number }[] {
  const due: { id: string; at: number }[] = []
  const now = reads.now()
  for (const [id, { child }] of reads.sessions) {
    if (child || reads.viewed?.(id) || reads.childWorkOpen(id) || reads.hasOpenDispatch(id)) {
      continue
    }
    const at = reads.sessions.lastActivityAt(id) ?? now
    if (unclosable.get(id) === at) {
      continue
    }
    if (now - at >= SPARE_AGENT_IDLE_MS) {
      due.push({ id, at })
    }
  }
  return due.sort((a, b) => b.at - a.at)
}

export function nextSpareDelayMs(
  reads: SpareAgentReads,
  idleWindow: IdleWindow,
  unclosable: ReadonlyMap<string, number>
): number | null {
  const now = reads.now()
  let soonest: number | null = null
  let unviewedReadyCount = 0
  for (const [id, { child }] of reads.sessions) {
    if (!child) {
      if (reads.viewed?.(id) || reads.childWorkOpen(id) || reads.hasOpenDispatch(id)) {
        continue
      }
      const at = reads.sessions.lastActivityAt(id) ?? now
      if (unclosable.get(id) === at) {
        continue
      }
      const remaining = Math.max(MIN_RECHECK_MS, SPARE_AGENT_IDLE_MS - (now - at))
      soonest = soonest === null ? remaining : Math.min(soonest, remaining)
      continue
    }
    const threshold = idleStopThresholdMs(id, reads, idleWindow)
    if (threshold === null) {
      continue
    }
    if (child.phase !== 'starting' && !reads.viewed?.(id)) {
      unviewedReadyCount += 1
    }
    const remaining =
      child.phase === 'starting'
        ? threshold
        : Math.max(MIN_RECHECK_MS, threshold - (now - (reads.sessions.lastActivityAt(id) ?? now)))
    soonest = soonest === null ? remaining : Math.min(soonest, remaining)
  }
  if (unviewedReadyCount > MAX_UNVIEWED_IDLE_AGENTS) {
    return MIN_RECHECK_MS
  }
  return soonest
}

export function hasAnyLiveChild(reads: SpareAgentReads): boolean {
  for (const [, { child }] of reads.sessions) {
    if (child) {
      return true
    }
  }
  return false
}

export function hasExcessUnviewedReadyChildren(reads: SpareAgentReads): boolean {
  let count = 0
  for (const [id, { child }] of reads.sessions) {
    if (
      child &&
      child.phase !== 'starting' &&
      !reads.viewed?.(id) &&
      ++count > MAX_UNVIEWED_IDLE_AGENTS
    ) {
      return true
    }
  }
  return false
}
