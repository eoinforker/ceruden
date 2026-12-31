// Structured `nothing_to_do` run outcome evaluator, complementing `src/shared/bot-quiet-result.ts`.
// Mutually exclusive with side-effecting tool calls and permitted only on unprompted schedules.
import { isQuietBotResult } from '../../bot-quiet-result'
import { sliceAtCodeUnitLimit } from '../../text/surrogate-safe-text-slice'

export const QUIET_OUTCOME_MAX_REASON_CHARS = 300

export type QuietRunTriggerKind =
  | 'scheduled'
  | 'manual'
  | 'mention'
  | 'webhook'
  | 'event'
  | 'retry'
  | 'child'

export type QuietRunContext = {
  trigger: QuietRunTriggerKind
  requestedBy: string | null
  parentRunId: string | null
}

export type QuietDeclaration = {
  kind: 'nothing_to_do'
  reason: string
  declaredAt: string
}

export type QuietOutcomeDecision =
  | { outcome: 'nothing_to_do'; declaration: QuietDeclaration; suppressDelivery: true }
  | {
      outcome: 'reply'
      reason: 'not_eligible' | 'side_effect_recorded' | 'edit_attempted' | 'not_declared'
      suppressDelivery: false
    }

export type DeclareQuietResult =
  | { ok: true; declaration: QuietDeclaration }
  | { ok: false; reason: 'not_eligible' | 'already_acted' | 'sealed' | 'empty_reason' }

export type RecordSideEffectResult =
  | { allowed: true }
  | { allowed: false; reason: 'already_declared' | 'sealed' }

export type WithdrawQuietResult = { ok: true } | { ok: false; reason: 'not_declared' | 'sealed' }

export type IdleSkipConfig = {
  isScheduled: boolean
  skipWhenIdle?: boolean
  hasNewWork: boolean
  hasPendingFollowUp?: boolean
  forced?: boolean
}

function isZeroCount(value: number): boolean {
  return Number.isInteger(value) && value === 0
}

function normalizeReason(raw: string): string {
  if (typeof raw !== 'string') {
    return ''
  }
  return sliceAtCodeUnitLimit(
    raw.replace(/\s+/g, ' ').trim(),
    QUIET_OUTCOME_MAX_REASON_CHARS
  ).trimEnd()
}

/** Only unprompted scheduled runs (no human requester and no parent run) may end quietly. */
export function mayDeclareNothingToDo(context: QuietRunContext): boolean {
  return (
    context.trigger === 'scheduled' && context.requestedBy === null && context.parentRunId === null
  )
}

/** Stateful guard enforcing mutual exclusion between `nothing_to_do` and side effects or edit attempts. */
export class QuietOutcomeGuard {
  private readonly context: QuietRunContext
  private readonly eligible: boolean
  private sideEffectCount = 0
  private attemptedEditCount = 0
  private failedEditCount = 0
  private declaration: QuietDeclaration | null = null
  private sealed = false

  constructor(context: QuietRunContext) {
    this.context = { ...context }
    this.eligible = mayDeclareNothingToDo(this.context)
  }

  get isSealed(): boolean {
    return this.sealed
  }

  get acted(): boolean {
    return this.sideEffectCount > 0 || this.attemptedEditCount > 0 || this.failedEditCount > 0
  }

  get attemptedEdits(): number {
    return this.attemptedEditCount
  }

  get failedEdits(): number {
    return this.failedEditCount
  }

  get currentDeclaration(): QuietDeclaration | null {
    return this.declaration ? { ...this.declaration } : null
  }

  recordSideEffect(): RecordSideEffectResult {
    if (this.sealed) {
      return { allowed: false, reason: 'sealed' }
    }
    if (this.declaration !== null) {
      return { allowed: false, reason: 'already_declared' }
    }
    this.sideEffectCount += 1
    return { allowed: true }
  }

  /** Records an edit attempt (including failed ones) so the turn cannot later claim `nothing_to_do`. */
  recordAttemptedEdit(options: { failed?: boolean } = {}): RecordSideEffectResult {
    if (this.sealed) {
      return { allowed: false, reason: 'sealed' }
    }
    if (this.declaration !== null) {
      return { allowed: false, reason: 'already_declared' }
    }
    this.attemptedEditCount += 1
    if (options.failed) {
      this.failedEditCount += 1
    }
    return { allowed: true }
  }

  recordFailedEdit(): RecordSideEffectResult {
    return this.recordAttemptedEdit({ failed: true })
  }

  declareNothingToDo(
    reason: string,
    declaredAt: string = new Date().toISOString()
  ): DeclareQuietResult {
    if (this.sealed) {
      return { ok: false, reason: 'sealed' }
    }
    if (!this.eligible) {
      return { ok: false, reason: 'not_eligible' }
    }
    if (this.acted) {
      return { ok: false, reason: 'already_acted' }
    }
    const normalized = normalizeReason(reason)
    if (normalized.length === 0) {
      return { ok: false, reason: 'empty_reason' }
    }
    const declaration: QuietDeclaration = {
      kind: 'nothing_to_do',
      reason: normalized,
      declaredAt
    }
    this.declaration = declaration
    return { ok: true, declaration: { ...declaration } }
  }

  withdrawDeclaration(): WithdrawQuietResult {
    if (this.sealed) {
      return { ok: false, reason: 'sealed' }
    }
    if (this.declaration === null) {
      return { ok: false, reason: 'not_declared' }
    }
    this.declaration = null
    return { ok: true }
  }

  seal(): QuietOutcomeDecision {
    this.sealed = true
    return evaluateQuietOutcome({
      context: this.context,
      declared: this.declaration,
      sideEffectCount: this.sideEffectCount,
      attemptedEditCount: this.attemptedEditCount,
      failedEditCount: this.failedEditCount
    })
  }
}

export function createQuietOutcomeGuard(context: QuietRunContext): QuietOutcomeGuard {
  return new QuietOutcomeGuard(context)
}

/** Stateless evaluator for a completed run's structured `nothing_to_do` outcome. */
export function evaluateQuietOutcome(input: {
  context: QuietRunContext
  declared: QuietDeclaration | null
  sideEffectCount: number
  attemptedEditCount?: number
  failedEditCount?: number
}): QuietOutcomeDecision {
  if (!mayDeclareNothingToDo(input.context)) {
    return { outcome: 'reply', reason: 'not_eligible', suppressDelivery: false }
  }
  if (!isZeroCount(input.sideEffectCount)) {
    return { outcome: 'reply', reason: 'side_effect_recorded', suppressDelivery: false }
  }
  if (!isZeroCount(input.attemptedEditCount ?? 0) || !isZeroCount(input.failedEditCount ?? 0)) {
    return { outcome: 'reply', reason: 'edit_attempted', suppressDelivery: false }
  }
  if (input.declared === null) {
    return { outcome: 'reply', reason: 'not_declared', suppressDelivery: false }
  }
  const reason = normalizeReason(input.declared.reason)
  if (reason.length === 0) {
    return { outcome: 'reply', reason: 'not_declared', suppressDelivery: false }
  }
  return {
    outcome: 'nothing_to_do',
    declaration: {
      kind: 'nothing_to_do',
      reason,
      declaredAt: input.declared.declaredAt
    },
    suppressDelivery: true
  }
}

/** Combines the structured `nothing_to_do` contract with the legacy `NO_REPLY` text sentinel. */
export function isStructuredOrLegacyQuiet(input: {
  context: QuietRunContext
  declared: QuietDeclaration | null
  sideEffectCount: number
  attemptedEditCount?: number
  failedEditCount?: number
  replyText?: string
}): boolean {
  if (evaluateQuietOutcome(input).suppressDelivery) {
    return true
  }
  return (
    mayDeclareNothingToDo(input.context) &&
    isZeroCount(input.sideEffectCount) &&
    isZeroCount(input.attemptedEditCount ?? 0) &&
    isZeroCount(input.failedEditCount ?? 0) &&
    typeof input.replyText === 'string' &&
    isQuietBotResult(input.replyText)
  )
}

/** Returns true when a scheduled run opted into `skipWhenIdle` and has nothing waiting. */
export function shouldSkipWhenIdle(config: IdleSkipConfig): boolean {
  return (
    config.isScheduled === true &&
    config.skipWhenIdle === true &&
    config.forced !== true &&
    config.hasNewWork === false &&
    config.hasPendingFollowUp !== true
  )
}
