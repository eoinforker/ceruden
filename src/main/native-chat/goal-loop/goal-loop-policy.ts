import {
  DEFAULT_GOAL_LOOP_MAX_ITERATIONS,
  type GoalLoopChangedEvent,
  type GoalLoopState
} from '../../../shared/native-chat/goal-loop-types'

export const GOAL_LOOP_COMPLETE_MARKER = '[GOAL_COMPLETE]'

export function createInitialGoalState(
  sessionId: string,
  criteria: string,
  timestamp: number,
  maxIterations = DEFAULT_GOAL_LOOP_MAX_ITERATIONS
): GoalLoopState {
  const trimmed = criteria.trim()
  if (trimmed === '') {
    throw new Error('Goal criteria must not be empty')
  }
  return {
    sessionId,
    criteria: trimmed,
    status: 'active',
    iteration: 1,
    maxIterations: Math.max(1, Math.min(20, Math.floor(maxIterations))),
    startedAt: timestamp,
    updatedAt: timestamp
  }
}

export type GoalLoopTurnCompletion = {
  readonly sessionId: string
  readonly turnId: string
  readonly outcome: string
  readonly awaitingUser?: boolean
}

export type GoalLoopHostAdapter = {
  subscribeTurnCompletions: (subscriber: {
    id: string
    emit: (event: {
      type: 'completion' | 'prompt' | 'end'
      completion?: GoalLoopTurnCompletion
    }) => void
    onClosed?: (sessionId: string) => void
  }) => () => void
  sendFollowUp: (sessionId: string, text: string) => Promise<boolean>
  readLastAssistantText: (sessionId: string) => Promise<string | null>
}

export type GoalLoopCoordinatorOptions = {
  readonly now?: () => number
  readonly followUpDelayMs?: number
  readonly defaultMaxIterations?: number
  readonly onChanged?: (event: GoalLoopChangedEvent) => void
}

const NEGATION_PATTERN =
  /\b(?:not\s+(?:yet\s+)?(?:met|complete|completed|achieved|satisfied|done)|still\s+(?:failing|incomplete|pending|broken)|remaining\s+(?:issues|failures|errors|work)|cannot\s+(?:confirm|verify)|criteria\s+(?:are|is)\s+not)\b/i

const EXPLICIT_COMPLETION_PATTERNS = [
  /\[GOAL_COMPLETE\]/i,
  /\ball\s+goal\s+criteria\s+(?:are|have\s+been)\s+(?:met|satisfied|verified)\b/i,
  /\bgoal\s+criteria\s+(?:are|have\s+been)\s+(?:met|satisfied|verified)\b/i,
  /\bgoal\s+(?:is\s+)?(?:complete|completed|achieved|satisfied)\b/i
]

/** True only when the agent explicitly confirms goal completion without negating it. */
export function isGoalCriteriaConfirmed(assistantText: string | null | undefined): boolean {
  if (!assistantText) {
    return false
  }
  const trimmed = assistantText.trim()
  if (trimmed === '') {
    return false
  }
  if (/\[GOAL_COMPLETE\]/i.test(trimmed)) {
    // Reject if the marker is only mentioned inside a negated sentence.
    const withoutMarker = trimmed.replace(/\[GOAL_COMPLETE\]/gi, '')
    if (
      !/\b(?:not\s+ready\s+for|cannot\s+emit|do\s+not\s+mark|before\s+marking)\b/i.test(
        withoutMarker
      )
    ) {
      return true
    }
    return false
  }
  if (NEGATION_PATTERN.test(trimmed)) {
    return false
  }
  return EXPLICIT_COMPLETION_PATTERNS.some((pattern) => pattern.test(trimmed))
}

export function buildGoalInitialPrompt(criteria: string, maxIterations: number): string {
  return [
    `Goal loop active (Pass 1 of ${maxIterations}).`,
    `Criteria: ${criteria}`,
    `Work autonomously until every criterion is verified. When all criteria are met, include ${GOAL_LOOP_COMPLETE_MARKER} in your final response.`
  ].join('\n')
}

export function buildGoalFollowUpPrompt(
  criteria: string,
  nextPass: number,
  maxIterations: number
): string {
  return [
    `Goal loop check (Pass ${nextPass} of ${maxIterations}).`,
    `Criteria: ${criteria}`,
    `Verify whether every criterion above is now met. If anything remains incomplete or failing, continue fixing and verifying it now. Once all criteria are confirmed met, include ${GOAL_LOOP_COMPLETE_MARKER} in your response.`
  ].join('\n')
}
