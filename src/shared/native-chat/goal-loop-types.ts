export type GoalLoopStatus = 'active' | 'paused' | 'completed' | 'capped' | 'stopped'

export type GoalLoopState = {
  readonly sessionId: string
  readonly criteria: string
  readonly status: GoalLoopStatus
  readonly iteration: number
  readonly maxIterations: number
  readonly startedAt: number
  readonly updatedAt: number
  readonly stopReason?: string
}

export type GoalLoopChangedEvent = {
  readonly sessionId: string
  readonly state: GoalLoopState | null
}

export type GoalLoopCommandAction =
  | { readonly kind: 'start'; readonly criteria: string }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'clear' }
  | { readonly kind: 'empty' }

export const GOAL_LOOP_COMMAND_NAME = 'goal'
export const DEFAULT_GOAL_LOOP_MAX_ITERATIONS = 8

const GOAL_COMMAND_PATTERN = /^\s*\/goal(?:\s+([\s\S]*))?$/i

/** Parse `/goal <criteria>`, `/goal pause`, `/goal resume`, `/goal clear`, or bare `/goal`. */
export function parseGoalLoopCommand(draft: string): GoalLoopCommandAction | null {
  const match = GOAL_COMMAND_PATTERN.exec(draft)
  if (!match) {
    return null
  }
  const rest = (match[1] ?? '').trim()
  if (rest === '') {
    return { kind: 'empty' }
  }
  const lower = rest.toLowerCase()
  if (lower === 'pause') {
    return { kind: 'pause' }
  }
  if (lower === 'resume') {
    return { kind: 'resume' }
  }
  if (lower === 'clear' || lower === 'stop' || lower === 'cancel') {
    return { kind: 'clear' }
  }
  return { kind: 'start', criteria: rest }
}
