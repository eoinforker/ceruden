import type {
  GoalLoopChangedEvent,
  GoalLoopState
} from '../../../shared/native-chat/goal-loop-types'
import {
  buildGoalFollowUpPrompt,
  evaluateGoalVerifyOutcome,
  isGoalCriteriaConfirmed,
  runGoalVerifyCommandSafe,
  type GoalLoopHostAdapter,
  type GoalLoopTurnCompletion,
  type PendingGoalVerifyFailure
} from './goal-loop-policy'

export type InternalGoalRecord = {
  state: GoalLoopState
  lastHandledTurnId: string | null
  awaitingResumeTurn: boolean
  pendingVerifyFailure: PendingGoalVerifyFailure | null
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
}

export function clearGoalRecordTimer(record: InternalGoalRecord): void {
  if (record.timer !== null) {
    clearTimeout(record.timer)
    record.timer = null
  }
}

export function emitGoalChangedEvent(
  listeners: Iterable<(event: GoalLoopChangedEvent) => void>,
  sessionId: string,
  state: GoalLoopState | null
): void {
  const event: GoalLoopChangedEvent = { sessionId, state }
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // Isolate subscriber failures from goal-loop state transitions.
    }
  }
}

export function buildNextPassFollowUp(record: InternalGoalRecord, now: () => number): string {
  const nextIteration = record.state.iteration + 1
  const verifyFailure = record.pendingVerifyFailure
  record.pendingVerifyFailure = null
  record.state = { ...record.state, iteration: nextIteration, updatedAt: now() }
  return buildGoalFollowUpPrompt(
    record.state.criteria,
    nextIteration,
    record.state.maxIterations,
    verifyFailure ?? undefined
  )
}

export type GoalTurnRunnerContext = {
  readonly host: GoalLoopHostAdapter | null
  readonly now: () => number
  readonly isActive: () => boolean
  readonly getState: () => GoalLoopState
  readonly setState: (next: GoalLoopState) => void
  readonly getPendingFailure: () => PendingGoalVerifyFailure | null
  readonly setPendingFailure: (failure: PendingGoalVerifyFailure | null) => void
  readonly pauseAndAwaitResume: (reason: string) => void
  readonly complete: (stopReason: string) => void
  readonly cap: (stopReason: string) => void
  readonly scheduleNextPass: () => void
}

export function goalPauseReasonForCompletion(completion: GoalLoopTurnCompletion): string | null {
  if (completion.awaitingUser) {
    return 'Waiting for your response'
  }
  if (completion.outcome === 'success') {
    return null
  }
  return completion.outcome === 'cancelled' || completion.outcome === 'interrupted'
    ? 'Interrupted by user'
    : 'Turn ended before goal completed'
}

export function goalCapStopReason(state: GoalLoopState, hasVerifyFailure: boolean): string {
  return hasVerifyFailure
    ? `Verification failed at pass limit (${state.maxIterations} passes)`
    : `Reached safety limit (${state.maxIterations} passes)`
}

/** Handles one active goal-loop turn completion, running verification before allowing completion. */
export async function processActiveGoalTurnCompletion(
  completion: GoalLoopTurnCompletion,
  ctx: GoalTurnRunnerContext
): Promise<void> {
  const pauseReason = goalPauseReasonForCompletion(completion)
  if (pauseReason) {
    ctx.pauseAndAwaitResume(pauseReason)
    return
  }
  if (!ctx.host) {
    return
  }
  const lastAssistantText = await ctx.host
    .readLastAssistantText(completion.sessionId)
    .catch(() => null)
  if (!ctx.isActive()) {
    return
  }
  const agentConfirmed = isGoalCriteriaConfirmed(lastAssistantText)
  const verifyCommand = ctx.getState().verifyCommand
  if (!verifyCommand) {
    if (agentConfirmed) {
      ctx.complete('Criteria confirmed met')
      return
    }
  } else {
    ctx.setState({
      ...ctx.getState(),
      lastVerify: { status: 'running', exitCode: null },
      updatedAt: ctx.now()
    })
    const outcome = await runGoalVerifyCommandSafe(ctx.host, completion.sessionId, verifyCommand)
    if (!ctx.isActive()) {
      return
    }
    const checkedAt = ctx.now()
    const verdict = evaluateGoalVerifyOutcome(verifyCommand, outcome, checkedAt)
    ctx.setPendingFailure(verdict.failure)
    ctx.setState({ ...ctx.getState(), lastVerify: verdict.lastVerify, updatedAt: checkedAt })
    if (verdict.passed && agentConfirmed) {
      ctx.complete('Verification passed & criteria met')
      return
    }
  }
  const state = ctx.getState()
  if (state.iteration >= state.maxIterations) {
    ctx.cap(goalCapStopReason(state, ctx.getPendingFailure() !== null))
    return
  }
  ctx.scheduleNextPass()
}

export async function dispatchGoalPromptToHost(args: {
  host: GoalLoopHostAdapter | null
  sessionId: string
  prompt: string
  setInFlight: (value: boolean) => void
  onFailed: () => void
}): Promise<void> {
  if (!args.host) {
    return
  }
  args.setInFlight(true)
  try {
    const ok = await args.host.sendFollowUp(args.sessionId, args.prompt)
    if (!ok) {
      args.onFailed()
    }
  } catch {
    args.onFailed()
  } finally {
    args.setInFlight(false)
  }
}
