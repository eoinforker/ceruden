import {
  DEFAULT_GOAL_LOOP_MAX_ITERATIONS,
  type GoalLoopChangedEvent,
  type GoalLoopState
} from '../../../shared/native-chat/goal-loop-types'

export const GOAL_LOOP_COMPLETE_MARKER = '[GOAL_COMPLETE]'
export const GOAL_LOOP_VERIFY_OUTPUT_MAX_CHARS = 4_000

export type GoalLoopVerifyOutcome = {
  readonly exitCode: number | null
  readonly output: string
  readonly timedOut?: boolean
}

export async function runGoalVerifyCommandSafe(
  host: GoalLoopHostAdapter | null,
  sessionId: string,
  command: string
): Promise<GoalLoopVerifyOutcome> {
  if (!host?.runVerifyCommand) {
    return { exitCode: null, output: 'Verification command runner is unavailable in this host.' }
  }
  try {
    return await host.runVerifyCommand(sessionId, command)
  } catch (error) {
    return {
      exitCode: null,
      output: (error instanceof Error ? error.message : String(error)) || 'Verification failed.'
    }
  }
}

export type PendingGoalVerifyFailure = {
  readonly command: string
  readonly exitCode: number | null
  readonly timedOut?: boolean
  readonly outputExcerpt: string
}

export function evaluateGoalVerifyOutcome(
  command: string,
  outcome: GoalLoopVerifyOutcome,
  checkedAt: number
): {
  readonly passed: boolean
  readonly lastVerify: NonNullable<GoalLoopState['lastVerify']>
  readonly failure: PendingGoalVerifyFailure | null
} {
  const outputExcerpt = truncateGoalVerifyOutput(outcome.output)
  const passed = outcome.exitCode === 0 && outcome.timedOut !== true
  return {
    passed,
    lastVerify: {
      status: passed ? 'passed' : 'failed',
      exitCode: passed ? 0 : outcome.exitCode,
      ...(outputExcerpt ? { outputExcerpt } : {}),
      checkedAt
    },
    failure: passed
      ? null
      : {
          command,
          exitCode: outcome.exitCode,
          ...(outcome.timedOut ? { timedOut: true } : {}),
          outputExcerpt
        }
  }
}

export function createInitialGoalState(
  sessionId: string,
  criteria: string,
  timestamp: number,
  maxIterations = DEFAULT_GOAL_LOOP_MAX_ITERATIONS,
  verifyCommand?: string
): GoalLoopState {
  const trimmed = criteria.trim()
  if (trimmed === '') {
    throw new Error('Goal criteria must not be empty')
  }
  const trimmedVerify = verifyCommand?.trim()
  return {
    sessionId,
    criteria: trimmed,
    ...(trimmedVerify ? { verifyCommand: trimmedVerify } : {}),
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
  runVerifyCommand?: (sessionId: string, command: string) => Promise<GoalLoopVerifyOutcome>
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

/** Keeps the tail of command output so final test/build diagnostics survive truncation. */
export function truncateGoalVerifyOutput(
  output: string,
  maxChars = GOAL_LOOP_VERIFY_OUTPUT_MAX_CHARS
): string {
  const trimmed = output.trim()
  if (trimmed.length <= maxChars) {
    return trimmed
  }
  const prefix = '[...truncated...]\n'
  const keep = Math.max(0, maxChars - prefix.length)
  return `${prefix}${trimmed.slice(trimmed.length - keep)}`
}

export function buildGoalInitialPrompt(
  criteria: string,
  maxIterations: number,
  verifyCommand?: string
): string {
  const lines = [`Goal loop active (Pass 1 of ${maxIterations}).`, `Criteria: ${criteria}`]
  if (verifyCommand) {
    lines.push(
      `Verification gate: \`${verifyCommand}\` (must exit 0 before completion is accepted).`
    )
  }
  lines.push(
    `Work autonomously until every criterion is verified. When all criteria are met, include ${GOAL_LOOP_COMPLETE_MARKER} in your final response.`
  )
  return lines.join('\n')
}

export function buildGoalFollowUpPrompt(
  criteria: string,
  nextPass: number,
  maxIterations: number,
  verifyFailure?: {
    readonly command: string
    readonly exitCode: number | null
    readonly timedOut?: boolean
    readonly outputExcerpt: string
  }
): string {
  if (verifyFailure) {
    const exitLabel = verifyFailure.timedOut
      ? 'timed out'
      : `exit code ${verifyFailure.exitCode ?? 'unknown'}`
    const outputBlock = verifyFailure.outputExcerpt
      ? `Output (tail):\n\`\`\`\n${verifyFailure.outputExcerpt}\n\`\`\``
      : 'Output: (empty)'
    return [
      `Goal loop check (Pass ${nextPass} of ${maxIterations}).`,
      `Criteria: ${criteria}`,
      `Verification command failed (${exitLabel}): \`${verifyFailure.command}\``,
      outputBlock,
      `Completion is blocked until the verification command exits 0. Fix the failure above, re-verify, and include ${GOAL_LOOP_COMPLETE_MARKER} once all criteria pass.`
    ].join('\n')
  }
  return [
    `Goal loop check (Pass ${nextPass} of ${maxIterations}).`,
    `Criteria: ${criteria}`,
    `Verify whether every criterion above is now met. If anything remains incomplete or failing, continue fixing and verifying it now. Once all criteria are confirmed met, include ${GOAL_LOOP_COMPLETE_MARKER} in your response.`
  ].join('\n')
}
