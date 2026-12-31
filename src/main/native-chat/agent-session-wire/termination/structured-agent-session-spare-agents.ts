import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import {
  collectDueChildlessConversations,
  collectDueSpareAgents,
  hasAnyLiveChild,
  hasExcessUnviewedReadyChildren,
  MAX_UNVIEWED_IDLE_AGENTS,
  MIN_RECHECK_MS,
  nextSpareDelayMs,
  SPARE_AGENT_IDLE_MS,
  spareAgents,
  VIEWED_IDLE_AGENT_MS,
  type IdleWindow,
  type SpareAgentReads
} from './structured-agent-session-spare-candidates'

export { MAX_UNVIEWED_IDLE_AGENTS, SPARE_AGENT_IDLE_MS, spareAgents, VIEWED_IDLE_AGENT_MS }

let allIdleHook: (() => void) | null = null
const activeStoppers = new Set<StructuredAgentSessionSpareAgentStop>()

/** Optional desktop hook invoked once spare-agent or journal-worker retirement leaves the engine idle. */
export function setSpareAgentsAllIdleHook(hook: (() => void) | null): void {
  allIdleHook = hook
}

/** True while any active session host still holds a live or starting agent process. */
export function hasAnyLiveSpareAgentChild(): boolean {
  for (const stopper of activeStoppers) {
    if (stopper.hasLiveChild()) {
      return true
    }
  }
  return false
}

/** Triggers idle heap compaction after journal SQL worker threads exit while no live agent processes remain. */
export function notifySpareAgentsBackendWorkersIdle(): void {
  if (allIdleHook && !hasAnyLiveSpareAgentChild()) {
    allIdleHook()
  }
}

/** Each idle agent holds its own ~50 MB process, so quiet agents retire promptly while typing warms them on demand. */
export class StructuredAgentSessionSpareAgentStop {
  private timer: ReturnType<typeof setTimeout> | null = null
  private timerDeadlineAt = 0
  private prewarmedSessionId: string | null = null
  private readonly effectiveReads: SpareAgentReads
  private readonly unclosableChildless = new Map<string, number>()

  constructor(
    private readonly reads: SpareAgentReads & {
      isDisposed: () => boolean
      logger: StructuredAgentSessionLogger
    },
    private readonly sweep: {
      idleWindow: IdleWindow
      /** Asks for the window again right before stopping; null leaves the agent running. */
      stop: (sessionId: string, window: () => number | null) => Promise<void>
    }
  ) {
    this.effectiveReads = {
      ...reads,
      viewed: (id) => Boolean(reads.viewed?.(id) || this.prewarmedSessionId === id)
    }
    activeStoppers.add(this)
  }

  hasLiveChild(): boolean {
    return !this.reads.isDisposed() && hasAnyLiveChild(this.reads)
  }

  /** Schedules one wake for the soonest eligible idle agent or childless conversation, and stops waking once none remain. */
  watch = (): void => this.schedule(false)

  /** Protects an explicitly pre-warmed unsubscribed session under VIEWED_IDLE_AGENT_MS until left or retired. */
  markPrewarmed = (sessionId: string): void => {
    if (this.reads.viewed?.(sessionId)) {
      return
    }
    const superseded = this.prewarmedSessionId !== null && this.prewarmedSessionId !== sessionId
    this.prewarmedSessionId = sessionId
    this.schedule(superseded)
  }

  /** Re-evaluates the pending wake immediately when a chat loses its last active subscriber. */
  onUnviewed = (sessionId?: string): void => {
    if (sessionId && this.prewarmedSessionId === sessionId) {
      this.prewarmedSessionId = null
    }
    this.schedule(true)
  }

  private schedule(recheck: boolean): void {
    if (this.reads.isDisposed()) {
      return
    }
    const now = this.reads.now()
    if (
      this.timer &&
      (this.timerDeadlineAt - now <= MIN_RECHECK_MS ||
        (!recheck && !hasExcessUnviewedReadyChildren(this.effectiveReads)))
    ) {
      return
    }
    const delayMs = nextSpareDelayMs(
      this.effectiveReads,
      this.sweep.idleWindow,
      this.unclosableChildless
    )
    if (delayMs === null) {
      return
    }
    const deadlineAt = now + delayMs
    if (this.timer) {
      if (deadlineAt >= this.timerDeadlineAt) {
        return
      }
      clearTimeout(this.timer)
      this.timer = null
    }
    this.timerDeadlineAt = deadlineAt
    this.timer = setTimeout(() => {
      this.timer = null
      this.timerDeadlineAt = 0
      void this.stopSpare().finally(() => {
        if (!this.reads.isDisposed()) {
          this.watch()
        }
      })
    }, delayMs)
    this.timer.unref?.()
  }

  dispose(): void {
    activeStoppers.delete(this)
    this.unclosableChildless.clear()
    clearTimeout(this.timer ?? undefined)
    this.timer = null
    this.timerDeadlineAt = 0
    this.prewarmedSessionId = null
  }

  private pruneUnclosable(): void {
    if (this.unclosableChildless.size === 0) {
      return
    }
    const present = new Set([...this.reads.sessions].filter(([, s]) => !s.child).map(([id]) => id))
    for (const id of this.unclosableChildless.keys()) {
      if (!present.has(id)) {
        this.unclosableChildless.delete(id)
      }
    }
  }

  private async stopSpare(): Promise<void> {
    if (this.reads.isDisposed()) {
      return
    }
    this.pruneUnclosable()
    const due = collectDueSpareAgents(this.effectiveReads, this.sweep.idleWindow)
    const dueChildless = collectDueChildlessConversations(
      this.effectiveReads,
      this.unclosableChildless
    )
    await Promise.all([
      ...due.map(({ id }) =>
        this.sweep
          .stop(id, () => {
            const match = collectDueSpareAgents(this.effectiveReads, this.sweep.idleWindow).find(
              (entry) => entry.id === id
            )
            return match ? match.requiredIdleMs : null
          })
          .catch((error: unknown) =>
            this.reads.logger.warn('stopping a spare idle agent failed', {
              scope: 'idle-sweep',
              sessionId: id,
              error
            })
          )
      ),
      ...dueChildless.map(async ({ id, at }) => {
        try {
          await this.sweep.stop(id, () =>
            collectDueChildlessConversations(this.effectiveReads, this.unclosableChildless).some(
              (entry) => entry.id === id
            )
              ? SPARE_AGENT_IDLE_MS
              : null
          )
        } catch (error: unknown) {
          this.reads.logger.warn('closing an idle conversation handle failed', {
            scope: 'idle-sweep',
            sessionId: id,
            error
          })
        }
        for (const [sessionId, { child }] of this.reads.sessions) {
          if (sessionId === id && !child && this.reads.sessions.lastActivityAt(id) === at) {
            this.unclosableChildless.set(id, at)
            break
          }
        }
      })
    ])
    if (this.prewarmedSessionId && due.some(({ id }) => id === this.prewarmedSessionId)) {
      this.prewarmedSessionId = null
    }
    if (due.length > 0 && !this.reads.isDisposed() && !hasAnyLiveChild(this.reads)) {
      allIdleHook?.()
    }
  }
}
