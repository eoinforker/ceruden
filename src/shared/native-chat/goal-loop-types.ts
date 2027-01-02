export type GoalLoopStatus = 'active' | 'paused' | 'completed' | 'capped' | 'stopped'

export type GoalLoopVerifyStatus = 'running' | 'passed' | 'failed'

export type GoalLoopVerifyResult = {
  readonly status: GoalLoopVerifyStatus
  readonly exitCode: number | null
  readonly outputExcerpt?: string
  readonly checkedAt?: number
}

export type GoalLoopState = {
  readonly sessionId: string
  readonly criteria: string
  readonly verifyCommand?: string
  readonly lastVerify?: GoalLoopVerifyResult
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
  | { readonly kind: 'start'; readonly criteria: string; readonly verifyCommand?: string }
  | { readonly kind: 'pause' }
  | { readonly kind: 'resume' }
  | { readonly kind: 'clear' }
  | { readonly kind: 'empty' }

export const GOAL_LOOP_COMMAND_NAME = 'goal'
export const DEFAULT_GOAL_LOOP_MAX_ITERATIONS = 8

const GOAL_COMMAND_PATTERN = /^\s*\/goal(?:\s+([\s\S]*))?$/i
const VERIFY_FLAG_PATTERN = /(^|\s)--verify(?:=|\s+|$)/

function readVerifyValue(
  input: string,
  startIndex: number
): { value: string; endIndex: number; valid: boolean } {
  let index = startIndex
  while (index < input.length && /\s/.test(input[index]!)) {
    index++
  }
  if (index >= input.length) {
    return { value: '', endIndex: index, valid: false }
  }
  const first = input[index]!
  if (first === '"' || first === "'") {
    const quote = first
    index++
    let value = ''
    let closed = false
    while (index < input.length) {
      const ch = input[index]!
      if (ch === '\\' && index + 1 < input.length) {
        const next = input[index + 1]!
        if (next === quote || next === '\\') {
          value += next
          index += 2
          continue
        }
      }
      if (ch === quote) {
        closed = true
        index++
        break
      }
      value += ch
      index++
    }
    return { value: value.trim(), endIndex: index, valid: closed }
  }
  let end = index
  while (end < input.length && !/\s/.test(input[end]!)) {
    end++
  }
  return { value: input.slice(index, end).trim(), endIndex: end, valid: true }
}

function extractVerifyFlag(rest: string): {
  hasFlag: boolean
  valid: boolean
  verifyCommand?: string
  remaining: string
} {
  const match = VERIFY_FLAG_PATTERN.exec(rest)
  if (!match) {
    return { hasFlag: false, valid: true, remaining: rest }
  }
  const leadingSpaceLen = match[1]?.length ?? 0
  const flagStart = match.index + leadingSpaceLen
  const afterFlag = match.index + match[0].length
  const parsed = readVerifyValue(rest, afterFlag)
  if (!parsed.valid || parsed.value === '') {
    return { hasFlag: true, valid: false, remaining: '' }
  }
  const before = rest.slice(0, flagStart).trim()
  const after = rest.slice(parsed.endIndex).trim()
  const remaining = [before, after].filter((part) => part !== '').join(' ')
  return { hasFlag: true, valid: true, verifyCommand: parsed.value, remaining }
}

/** Parse `/goal [--verify "<cmd>"] <criteria>`, `/goal pause`, `/goal resume`, `/goal clear`, or bare `/goal`. */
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
  const verify = extractVerifyFlag(rest)
  if (verify.hasFlag) {
    if (!verify.valid || !verify.verifyCommand) {
      return { kind: 'empty' }
    }
    const criteria = verify.remaining || `Verification passes: ${verify.verifyCommand}`
    return { kind: 'start', criteria, verifyCommand: verify.verifyCommand }
  }
  return { kind: 'start', criteria: rest }
}
