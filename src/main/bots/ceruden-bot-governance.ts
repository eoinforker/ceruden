// Composes Ceruden's shared bot governance primitives (TurnSlotPool, DailySpendLedger,
// evaluateQuietOutcome, createVisualCheckGate, corroborateMemoryStatements, shouldRunMemoryTidy,
// and turn-deadline env injection) for live bot execution in main.
import {
  corroborateMemoryStatements,
  createQuietOutcomeGuard,
  createVisualCheckGate,
  DailySpendLedger,
  evaluateMemoryTidyThreshold,
  evaluateQuietOutcome,
  formatTurnDeadlineIso,
  isStructuredOrLegacyQuiet,
  MAX_RUN_TIMEOUT_MINUTES,
  LEGACY_TURN_DEADLINE_ENV,
  TURN_DEADLINE_ENV,
  sanitizeBotRunOverrides,
  shouldRunMemoryTidy,
  TurnSlotPool,
  utcDayKey,
  type BudgetLimits,
  type CorroborationOptions,
  type MemoryStatementInput,
  type MemoryTidyThresholdOptions,
  type QuietOutcomeGuard,
  type QuietRunContext,
  type TryAcquireResult,
  type TurnPoolSnapshot,
  type TurnSlotLease,
  type TurnSlotRequest,
  type VisualCheckFinishDecision,
  type VisualCheckGate
} from '../../shared/bots/governance'
import type {
  BackgroundQuietEvaluationInput,
  BackgroundQuietEvaluationResult,
  BackgroundRunGovernanceOptions,
  BotTurnDeadlineOptions,
  CerudenBotGovernanceOptions,
  MemoryTidyGovernanceEvaluation,
  TidyUpDraftGovernanceOptions
} from './ceruden-bot-governance-types'

export { shouldRunMemoryTidy }
export type {
  BackgroundQuietEvaluationInput,
  BackgroundQuietEvaluationResult,
  BackgroundRunGovernanceOptions,
  BotTurnDeadlineOptions,
  CerudenBotGovernanceOptions,
  MemoryTidyGovernanceEvaluation,
  TidyUpDraftGovernanceOptions
}

const DEFAULT_MAX_CONCURRENT_BACKGROUND_RUNS = 4
const MS_PER_MINUTE = 60_000

/** Resolves effective turnTimeoutMinutes from explicit timeout and optional sanitized overrides. */
export function resolveGovernedTurnTimeoutMinutes(
  options?: BotTurnDeadlineOptions
): number | undefined {
  let effective = options?.turnTimeoutMinutes
  if (options?.runOverrides !== undefined) {
    const sanitized = sanitizeBotRunOverrides(options.runOverrides, options.capabilityPolicy)
    if (sanitized.overrides.timeoutMinutes !== undefined) {
      effective =
        effective !== undefined
          ? Math.min(effective, sanitized.overrides.timeoutMinutes)
          : sanitized.overrides.timeoutMinutes
    }
  }
  if (effective === undefined || !Number.isFinite(effective) || effective <= 0) {
    return undefined
  }
  return Math.min(MAX_RUN_TIMEOUT_MINUTES, effective)
}

/** Attaches `CERUDEN_TURN_DEADLINE` (ISO-8601 UTC) when `turnTimeoutMinutes` is valid, or strips any stale value. */
export function withBotTurnDeadlineEnv(
  env: Record<string, string>,
  options?: BotTurnDeadlineOptions
): Record<string, string> {
  const timeout =
    options?.runOverrides !== undefined
      ? resolveGovernedTurnTimeoutMinutes(options)
      : options?.turnTimeoutMinutes
  const deadline = formatTurnDeadlineIso(timeout, options?.nowMs)
  if (deadline) {
    return { ...env, [TURN_DEADLINE_ENV]: deadline, [LEGACY_TURN_DEADLINE_ENV]: deadline }
  }
  if (!Object.hasOwn(env, TURN_DEADLINE_ENV) && !Object.hasOwn(env, LEGACY_TURN_DEADLINE_ENV)) {
    return env
  }
  const next = { ...env }
  delete next[TURN_DEADLINE_ENV]
  delete next[LEGACY_TURN_DEADLINE_ENV]
  return next
}

/** Converts optional `turnTimeoutMinutes` into milliseconds, falling back to `defaultMs`. */
export function resolveBackgroundRunLimitMs(
  defaultMs: number,
  turnTimeoutMinutes?: number
): number {
  if (
    turnTimeoutMinutes === undefined ||
    !Number.isFinite(turnTimeoutMinutes) ||
    turnTimeoutMinutes <= 0
  ) {
    return defaultMs
  }
  return Math.max(
    1,
    Math.round(Math.min(MAX_RUN_TIMEOUT_MINUTES, turnTimeoutMinutes) * MS_PER_MINUTE)
  )
}

/** Acquires a background turn slot when governance metadata is supplied, returning a no-op releaser otherwise. */
export async function acquireGovernedBackgroundRunSlot(
  options?: BackgroundRunGovernanceOptions
): Promise<() => void> {
  if (!options?.botId || !options?.sessionId) {
    return () => undefined
  }
  const governance = options.governance ?? getDefaultCerudenBotGovernance()
  const lease = await governance.acquireBackgroundSlot(
    {
      turnId: options.sessionId,
      botId: options.botId,
      parentTurnId: options.parentTurnId ?? null,
      parentBlockedOnChild: options.parentBlockedOnChild
    },
    options.abortSignal
  )
  return lease.release
}

/** Evaluates quiet outcome for a finished background run when `quietContext` is configured. */
export function evaluateBackgroundRunCompletionQuiet(
  governance: BackgroundRunGovernanceOptions | undefined,
  replyText?: string
): BackgroundQuietEvaluationResult | null {
  if (!governance?.quietContext) {
    return null
  }
  const controller = governance.governance ?? getDefaultCerudenBotGovernance()
  const result = controller.evaluateQuietRunCompletion({
    sessionId: governance.sessionId,
    context: governance.quietContext,
    declared: governance.declaredQuiet,
    sideEffectCount: governance.sideEffectCount,
    attemptedEditCount: governance.attemptedEditCount,
    failedEditCount: governance.failedEditCount,
    replyText: replyText ?? governance.replyText
  })
  governance.onQuietEvaluated?.(result)
  return result
}

/** Evaluates memory tidy-up threshold hysteresis and multi-source corroboration in one pass. */
export function evaluateMemoryTidyGovernance(args: {
  currentBytes: number
  statements?: readonly MemoryStatementInput[]
  tidyOptions?: MemoryTidyThresholdOptions
  corroborationOptions?: CorroborationOptions
}): MemoryTidyGovernanceEvaluation {
  return {
    shouldTidy: shouldRunMemoryTidy(args.currentBytes, args.tidyOptions),
    threshold: evaluateMemoryTidyThreshold(args.currentBytes, args.tidyOptions),
    corroboration: corroborateMemoryStatements(args.statements ?? [], args.corroborationOptions)
  }
}

/** Runtime coordinator for Ceruden bot turn slots, daily USD spend, quiet outcomes, and visual checks. */
export class CerudenBotGovernance {
  readonly spendLedger: DailySpendLedger
  readonly slotPool: TurnSlotPool
  private readonly now: () => number
  private readonly visualGates = new Map<string, VisualCheckGate>()
  private readonly quietGuards = new Map<string, QuietOutcomeGuard>()

  constructor(options: CerudenBotGovernanceOptions = {}) {
    this.now = options.now ?? (() => Date.now())
    this.spendLedger = options.ledger ?? new DailySpendLedger()
    this.slotPool = new TurnSlotPool({
      maxConcurrent: options.maxConcurrent ?? DEFAULT_MAX_CONCURRENT_BACKGROUND_RUNS,
      limits: options.limits,
      ledger: this.spendLedger,
      now: this.now
    })
  }

  updateBudgetLimits(limits: BudgetLimits): void {
    this.slotPool.updateLimits(limits)
  }
  recordSpend(botId: string, usd: number, atMs: number = this.now()): void {
    this.spendLedger.record(botId, usd, atMs)
  }
  recordSpendSpan(botId: string, usd: number, startMs: number, endMs: number): void {
    this.spendLedger.recordSpan(botId, usd, startMs, endMs)
  }
  tryAcquireBackgroundSlot(request: TurnSlotRequest): TryAcquireResult {
    return this.slotPool.tryAcquire(request)
  }
  acquireBackgroundSlot(request: TurnSlotRequest, signal?: AbortSignal): Promise<TurnSlotLease> {
    return this.slotPool.acquire(request, signal)
  }
  getSlotSnapshot(): TurnPoolSnapshot {
    return this.slotPool.status()
  }
  getQuietGuard(sessionId: string): QuietOutcomeGuard | undefined {
    return this.quietGuards.get(sessionId)
  }
  checkVisualGateCanFinish(
    sessionId: string,
    options?: { visionCapable?: boolean }
  ): VisualCheckFinishDecision {
    return this.visualGates.get(sessionId)?.canFinish(options) ?? { allowed: true }
  }
  prepareTurnEnv(
    env: Record<string, string>,
    options?: BotTurnDeadlineOptions
  ): Record<string, string> {
    return withBotTurnDeadlineEnv(env, { nowMs: this.now(), ...options })
  }
  evaluateMemoryTidy(
    args: Parameters<typeof evaluateMemoryTidyGovernance>[0]
  ): MemoryTidyGovernanceEvaluation {
    return evaluateMemoryTidyGovernance(args)
  }

  getSpendSummary(
    botId: string,
    atMs: number = this.now()
  ): { day: string; globalUsd: number; botUsd: number } {
    const day = utcDayKey(atMs)
    return {
      day,
      globalUsd: this.spendLedger.spentGlobal(day),
      botUsd: this.spendLedger.spentForBot(botId, day)
    }
  }

  beginQuietGuard(sessionId: string, context: QuietRunContext): QuietOutcomeGuard {
    const guard = createQuietOutcomeGuard(context)
    this.quietGuards.set(sessionId, guard)
    return guard
  }

  evaluateQuietRunCompletion(
    input: BackgroundQuietEvaluationInput
  ): BackgroundQuietEvaluationResult {
    const guard = input.sessionId ? this.quietGuards.get(input.sessionId) : undefined
    if (input.sessionId) {
      this.quietGuards.delete(input.sessionId)
    }
    const decision = guard
      ? guard.seal()
      : evaluateQuietOutcome({
          context: input.context,
          declared: input.declared ?? null,
          sideEffectCount: input.sideEffectCount ?? 0,
          attemptedEditCount: input.attemptedEditCount ?? 0,
          failedEditCount: input.failedEditCount ?? 0
        })
    const suppressDelivery =
      decision.suppressDelivery ||
      (input.replyText !== undefined &&
        isStructuredOrLegacyQuiet({
          context: input.context,
          declared: guard ? guard.currentDeclaration : (input.declared ?? null),
          sideEffectCount: guard && guard.acted ? 1 : (input.sideEffectCount ?? 0),
          attemptedEditCount: guard ? guard.attemptedEdits : (input.attemptedEditCount ?? 0),
          failedEditCount: guard ? guard.failedEdits : (input.failedEditCount ?? 0),
          replyText: input.replyText
        }))
    return { decision, suppressDelivery }
  }

  getOrCreateVisualGate(sessionId: string, initialTurn = 0): VisualCheckGate {
    let gate = this.visualGates.get(sessionId)
    if (!gate) {
      gate = createVisualCheckGate(initialTurn)
      this.visualGates.set(sessionId, gate)
    }
    return gate
  }

  clearSessionState(sessionId: string): void {
    this.visualGates.delete(sessionId)
    this.quietGuards.delete(sessionId)
  }
}

export const createCerudenBotGovernance = (
  options?: CerudenBotGovernanceOptions
): CerudenBotGovernance => new CerudenBotGovernance(options)

let defaultGovernance = createCerudenBotGovernance()
export const getDefaultCerudenBotGovernance = (): CerudenBotGovernance => defaultGovernance
