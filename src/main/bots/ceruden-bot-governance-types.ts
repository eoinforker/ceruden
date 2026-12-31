// Types and compact runtime helpers for Ceruden live bot governance.
import type {
  BotCapabilityPolicy,
  BudgetLimits,
  CorroborationOptions,
  CorroborationResult,
  DailySpendLedger,
  MemoryStatementInput,
  MemoryTidyThresholdDecision,
  MemoryTidyThresholdOptions,
  QuietDeclaration,
  QuietOutcomeDecision,
  QuietRunContext
} from '../../shared/bots/governance'
import type { CerudenBotGovernance } from './ceruden-bot-governance'

export type BotTurnDeadlineOptions = {
  turnTimeoutMinutes?: number
  nowMs?: number
  runOverrides?: unknown
  capabilityPolicy?: BotCapabilityPolicy
}

export type CerudenBotGovernanceOptions = {
  maxConcurrent?: number
  limits?: BudgetLimits
  ledger?: DailySpendLedger
  now?: () => number
}

export type BackgroundQuietEvaluationInput = {
  sessionId?: string
  context: QuietRunContext
  declared?: QuietDeclaration | null
  sideEffectCount?: number
  attemptedEditCount?: number
  failedEditCount?: number
  replyText?: string
}

export type BackgroundQuietEvaluationResult = {
  decision: QuietOutcomeDecision
  suppressDelivery: boolean
}

export type MemoryTidyGovernanceEvaluation = {
  shouldTidy: boolean
  threshold: MemoryTidyThresholdDecision
  corroboration: CorroborationResult
}

export type BackgroundRunGovernanceOptions = {
  governance?: CerudenBotGovernance
  botId?: string
  sessionId?: string
  turnTimeoutMinutes?: number
  parentTurnId?: string | null
  parentBlockedOnChild?: boolean
  quietContext?: QuietRunContext
  declaredQuiet?: QuietDeclaration | null
  sideEffectCount?: number
  attemptedEditCount?: number
  failedEditCount?: number
  replyText?: string
  abortSignal?: AbortSignal
  onQuietEvaluated?: (result: BackgroundQuietEvaluationResult) => void
}

export type TidyUpDraftGovernanceOptions = {
  statements?: readonly MemoryStatementInput[]
  corroborationOptions?: CorroborationOptions
  tidyOptions?: MemoryTidyThresholdOptions
  enforceTidyThreshold?: boolean
}
