import {
  DEFAULT_GOAL_LOOP_MAX_ITERATIONS,
  type GoalLoopChangedEvent,
  type GoalLoopState
} from '../../../shared/native-chat/goal-loop-types'
import {
  buildGoalFollowUpPrompt,
  buildGoalInitialPrompt,
  createInitialGoalState,
  isGoalCriteriaConfirmed,
  type GoalLoopCoordinatorOptions,
  type GoalLoopHostAdapter,
  type GoalLoopTurnCompletion
} from './goal-loop-policy'

export type { GoalLoopCoordinatorOptions, GoalLoopHostAdapter, GoalLoopTurnCompletion }

type InternalGoalRecord = {
  state: GoalLoopState
  lastHandledTurnId: string | null
  awaitingResumeTurn: boolean
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
}

const DEFAULT_FOLLOW_UP_DELAY_MS = 750
const SUBSCRIBER_ID = 'ceruden-goal-loop-coordinator'

/** Autonomous multi-turn goal coordinator driving verification follow-up turns per session. */
export class GoalLoopCoordinator {
  private readonly records = new Map<string, InternalGoalRecord>()
  private readonly listeners = new Set<(event: GoalLoopChangedEvent) => void>()
  private readonly now: () => number
  private readonly followUpDelayMs: number
  private readonly defaultMaxIterations: number
  private unsubscribeHost: (() => void) | null = null
  private host: GoalLoopHostAdapter | null = null
  private disposed = false

  constructor(host?: GoalLoopHostAdapter | null, options: GoalLoopCoordinatorOptions = {}) {
    this.now = options.now ?? Date.now
    this.followUpDelayMs = Math.max(0, options.followUpDelayMs ?? DEFAULT_FOLLOW_UP_DELAY_MS)
    this.defaultMaxIterations = Math.max(
      1,
      Math.floor(options.defaultMaxIterations ?? DEFAULT_GOAL_LOOP_MAX_ITERATIONS)
    )
    if (options.onChanged) {
      this.listeners.add(options.onChanged)
    }
    if (host) {
      this.attachHost(host)
    }
  }

  attachHost(host: GoalLoopHostAdapter | null): void {
    this.unsubscribeHost?.()
    this.unsubscribeHost = null
    this.host = host
    if (!host || this.disposed) {
      return
    }
    this.unsubscribeHost = host.subscribeTurnCompletions({
      id: SUBSCRIBER_ID,
      emit: (event) => {
        if (event.type === 'completion' && event.completion) {
          void this.handleTurnCompletion(event.completion)
        }
      },
      onClosed: (sessionId) => this.handleSessionClosed(sessionId)
    })
  }

  onChanged(listener: (event: GoalLoopChangedEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  get(sessionId: string): GoalLoopState | null {
    return this.records.get(sessionId)?.state ?? null
  }

  start(
    sessionId: string,
    criteria: string,
    options?: { maxIterations?: number; sendInitial?: boolean }
  ): GoalLoopState {
    if (this.disposed) {
      throw new Error('GoalLoopCoordinator is disposed')
    }
    const existing = this.records.get(sessionId)
    if (existing) {
      this.clearRecordTimer(existing)
    }
    const state = createInitialGoalState(
      sessionId,
      criteria,
      this.now(),
      options?.maxIterations ?? this.defaultMaxIterations
    )
    const record: InternalGoalRecord = {
      state,
      lastHandledTurnId: null,
      awaitingResumeTurn: false,
      timer: null,
      inFlight: false
    }
    this.records.set(sessionId, record)
    this.emit(sessionId, state)
    if (options?.sendInitial !== false && this.host) {
      void this.dispatchPrompt(
        sessionId,
        record,
        buildGoalInitialPrompt(state.criteria, state.maxIterations)
      )
    }
    return state
  }

  pause(sessionId: string, reason?: string): GoalLoopState | null {
    const record = this.records.get(sessionId)
    if (!record || record.state.status !== 'active') {
      return record?.state ?? null
    }
    return this.transition(sessionId, record, {
      status: 'paused',
      ...(reason ? { stopReason: reason } : {})
    })
  }

  resume(sessionId: string, options?: { triggerFollowUp?: boolean }): GoalLoopState | null {
    const record = this.records.get(sessionId)
    if (!record || record.state.status !== 'paused') {
      return record?.state ?? null
    }
    if (record.state.iteration >= record.state.maxIterations) {
      return this.transition(sessionId, record, {
        status: 'capped',
        stopReason: 'Reached max passes'
      })
    }
    const { stopReason: _removed, ...rest } = record.state
    record.state = { ...rest, status: 'active', updatedAt: this.now() }
    this.emit(sessionId, record.state)

    if (options?.triggerFollowUp === true || record.awaitingResumeTurn) {
      record.awaitingResumeTurn = false
      this.scheduleNextPass(sessionId, record)
    }
    return record.state
  }

  clear(sessionId: string): boolean {
    const record = this.records.get(sessionId)
    if (!record) {
      return false
    }
    this.clearRecordTimer(record)
    this.records.delete(sessionId)
    this.emit(sessionId, null)
    return true
  }

  handleSessionClosed(sessionId: string): void {
    this.clear(sessionId)
  }

  async handleTurnCompletion(completion: GoalLoopTurnCompletion): Promise<void> {
    if (this.disposed) {
      return
    }
    const record = this.records.get(completion.sessionId)
    if (!record || record.lastHandledTurnId === completion.turnId) {
      return
    }
    record.lastHandledTurnId = completion.turnId

    if (record.state.status !== 'active') {
      record.awaitingResumeTurn = record.awaitingResumeTurn || record.state.status === 'paused'
      return
    }
    if (completion.awaitingUser) {
      return this.pauseAndAwaitResume(completion.sessionId, record, 'Waiting for your response')
    }
    if (completion.outcome !== 'success') {
      const interrupted = completion.outcome === 'cancelled' || completion.outcome === 'interrupted'
      return this.pauseAndAwaitResume(
        completion.sessionId,
        record,
        interrupted ? 'Interrupted by user' : 'Turn ended before goal completed'
      )
    }
    if (!this.host) {
      return
    }
    const lastAssistantText = await this.host
      .readLastAssistantText(completion.sessionId)
      .catch(() => null)
    if (!this.isActiveRecord(completion.sessionId, record)) {
      return
    }
    if (isGoalCriteriaConfirmed(lastAssistantText)) {
      this.transition(completion.sessionId, record, {
        status: 'completed',
        stopReason: 'Criteria confirmed met'
      })
      return
    }
    if (record.state.iteration >= record.state.maxIterations) {
      this.transition(completion.sessionId, record, {
        status: 'capped',
        stopReason: `Reached safety limit (${record.state.maxIterations} passes)`
      })
      return
    }
    this.scheduleNextPass(completion.sessionId, record)
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.unsubscribeHost?.()
    this.unsubscribeHost = null
    this.host = null
    for (const record of this.records.values()) {
      this.clearRecordTimer(record)
    }
    this.records.clear()
    this.listeners.clear()
  }

  private isActiveRecord(sessionId: string, record: InternalGoalRecord): boolean {
    return (
      !this.disposed && this.records.get(sessionId) === record && record.state.status === 'active'
    )
  }

  private transition(
    sessionId: string,
    record: InternalGoalRecord,
    patch: Partial<GoalLoopState>
  ): GoalLoopState {
    this.clearRecordTimer(record)
    record.state = { ...record.state, ...patch, updatedAt: this.now() }
    this.emit(sessionId, record.state)
    return record.state
  }

  private pauseAndAwaitResume(sessionId: string, record: InternalGoalRecord, reason: string): void {
    this.pause(sessionId, reason)
    record.awaitingResumeTurn = true
  }

  private scheduleNextPass(sessionId: string, record: InternalGoalRecord): void {
    this.clearRecordTimer(record)
    const timer = setTimeout(() => {
      record.timer = null
      if (!this.isActiveRecord(sessionId, record) || record.inFlight) {
        return
      }
      if (record.state.iteration >= record.state.maxIterations) {
        this.transition(sessionId, record, {
          status: 'capped',
          stopReason: `Reached safety limit (${record.state.maxIterations} passes)`
        })
        return
      }
      const nextIteration = record.state.iteration + 1
      record.state = { ...record.state, iteration: nextIteration, updatedAt: this.now() }
      this.emit(sessionId, record.state)
      void this.dispatchPrompt(
        sessionId,
        record,
        buildGoalFollowUpPrompt(record.state.criteria, nextIteration, record.state.maxIterations)
      )
    }, this.followUpDelayMs)
    timer.unref?.()
    record.timer = timer
  }

  private async dispatchPrompt(
    sessionId: string,
    record: InternalGoalRecord,
    prompt: string
  ): Promise<void> {
    if (!this.host || this.disposed) {
      return
    }
    record.inFlight = true
    try {
      const ok = await this.host.sendFollowUp(sessionId, prompt)
      if (!ok && this.isActiveRecord(sessionId, record)) {
        this.pauseAndAwaitResume(sessionId, record, 'Could not send follow-up turn')
      }
    } catch {
      if (this.isActiveRecord(sessionId, record)) {
        this.pauseAndAwaitResume(sessionId, record, 'Could not send follow-up turn')
      }
    } finally {
      record.inFlight = false
    }
  }

  private clearRecordTimer(record: InternalGoalRecord): void {
    if (record.timer !== null) {
      clearTimeout(record.timer)
      record.timer = null
    }
  }

  private emit(sessionId: string, state: GoalLoopState | null): void {
    const event: GoalLoopChangedEvent = { sessionId, state }
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // Isolate subscriber failures from goal-loop state transitions.
      }
    }
  }
}
