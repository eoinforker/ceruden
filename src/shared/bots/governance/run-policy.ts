// Capability-locked per-run override sanitizer ("how well and how fast, never what it may do")
// and deterministic Web Crypto bundle hashing for a bot's soul + attached skills.

export const TURN_DEADLINE_ENV = 'CERUDEN_TURN_DEADLINE'
/** Bots saved by earlier versions still read this name. */
export const LEGACY_TURN_DEADLINE_ENV = 'PERIENT_TURN_DEADLINE'
export const MAX_RUN_TIMEOUT_MINUTES = 240
export const BOT_BUDGET_TIERS_USD = [1, 5, 25, 100] as const

const ALLOWED_KEYS: ReadonlySet<string> = new Set([
  'model',
  'reasoning',
  'timeoutMinutes',
  'budgetUsd',
  'webSearch'
])
const LOCKED_KEYS: ReadonlySet<string> = new Set([
  'tools',
  'connectors',
  'asks',
  'memory',
  'skills',
  'permissionMode',
  'hostMcpServers',
  'projectSecretGrants',
  'hostedTools',
  'shell',
  'bash'
])
const ALLOWED_TOOL_TYPES: ReadonlySet<string> = new Set(['function'])
const BUNDLE_HASH_VERSION = 'perient-bot-bundle-v1'
const MS_PER_MINUTE = 60_000
const MAX_DATE_MS = 8.64e15

export type BotRunOverride = {
  model?: string
  reasoning?: string
  timeoutMinutes?: number
  budgetUsd?: number
  webSearch?: false
}

export type BotCapabilityPolicy = {
  defaultModel?: string
  allowedModels?: readonly string[]
  allowedReasoningByModel?: Readonly<Record<string, readonly string[]>>
  maxTimeoutMinutes?: number
  allowedBudgetTiersUsd?: readonly number[]
  maxBudgetUsd?: number
  parentBudgetUsd?: number
  requireStrictChildNarrowing?: boolean
}

export type BotRunOverrideRejectionReason =
  | 'capability_locked'
  | 'unknown_key'
  | 'invalid_value'
  | 'widens_web_search'
  | 'model_not_allowed'
  | 'reasoning_not_allowed'
  | 'invalid_budget_tier'
  | 'exceeds_max_budget'
  | 'exceeds_parent_budget'

export type BotRunOverrideRejection = {
  key: string
  reason: BotRunOverrideRejectionReason
  message: string
}

export type SanitizeBotRunOverrideResult = {
  overrides: BotRunOverride
  rejected: BotRunOverrideRejection[]
  ok: boolean
}

export class BotRunPolicyError extends Error {
  readonly rejections: readonly BotRunOverrideRejection[]
  constructor(message: string, rejections: readonly BotRunOverrideRejection[] = []) {
    super(message)
    this.name = 'BotRunPolicyError'
    this.rejections = rejections
  }
}

export type BotBundleSkill = { name: string; content: string }

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.includes('\0')) {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function pushRejection(
  list: BotRunOverrideRejection[],
  key: string,
  reason: BotRunOverrideRejectionReason,
  message: string
): undefined {
  list.push({ key, reason, message })
  return undefined
}

const finiteCap = (value: number | null | undefined): number | undefined =>
  value === undefined || value === null ? undefined : Number.isFinite(value) ? value : 0

function validateBudget(
  value: unknown,
  policy: BotCapabilityPolicy,
  rejected: BotRunOverrideRejection[]
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return pushRejection(rejected, 'budgetUsd', 'invalid_value', 'must be a finite positive number')
  }
  if (policy.allowedBudgetTiersUsd && !policy.allowedBudgetTiersUsd.includes(value)) {
    return pushRejection(rejected, 'budgetUsd', 'invalid_budget_tier', `${value} is not allowed`)
  }
  const maxBudget = finiteCap(policy.maxBudgetUsd)
  if (maxBudget !== undefined && value > maxBudget) {
    return pushRejection(rejected, 'budgetUsd', 'exceeds_max_budget', `exceeds ${maxBudget}`)
  }
  const parentBudget = finiteCap(policy.parentBudgetUsd)
  if (parentBudget !== undefined) {
    const over = policy.requireStrictChildNarrowing ? value >= parentBudget : value > parentBudget
    if (over) {
      return pushRejection(
        rejected,
        'budgetUsd',
        'exceeds_parent_budget',
        `child budget ${value} cannot exceed parent ${parentBudget}`
      )
    }
  }
  return value
}

/** Allowlist check for inference tool types (never a denylist that misses new hosted tools). */
export function isAllowedInferenceToolType(toolType: unknown): toolType is 'function' {
  return typeof toolType === 'string' && ALLOWED_TOOL_TYPES.has(toolType)
}

/** Returns the effective child budget tier, never raising above the parent's cap. */
export function narrowChildBudgetUsd(parentBudgetUsd: number, requestedBudgetUsd?: number): number {
  if (!Number.isFinite(parentBudgetUsd) || parentBudgetUsd <= 0) {
    return 0
  }
  if (
    requestedBudgetUsd === undefined ||
    !Number.isFinite(requestedBudgetUsd) ||
    requestedBudgetUsd <= 0
  ) {
    return parentBudgetUsd
  }
  return Math.min(parentBudgetUsd, requestedBudgetUsd)
}

/** Strips any disallowed or capability-widening field and reports every rejection. */
export function sanitizeBotRunOverrides(
  raw: unknown,
  policy: BotCapabilityPolicy = {}
): SanitizeBotRunOverrideResult {
  if (raw === undefined || raw === null) {
    return { overrides: {}, rejected: [], ok: true }
  }
  if (!isPlainRecord(raw)) {
    return {
      overrides: {},
      rejected: [{ key: '$root', reason: 'invalid_value', message: 'overrides must be an object' }],
      ok: false
    }
  }
  const overrides: BotRunOverride = {}
  const rejected: BotRunOverrideRejection[] = []
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_KEYS.has(key)) {
      const locked = LOCKED_KEYS.has(key)
      pushRejection(
        rejected,
        key,
        locked ? 'capability_locked' : 'unknown_key',
        locked ? `"${key}" is capability-locked` : `unknown override key "${key}"`
      )
    }
  }
  if (raw.model !== undefined) {
    const model = nonEmptyString(raw.model)
    if (!model) {
      pushRejection(rejected, 'model', 'invalid_value', 'model must be a non-empty string')
    } else if (policy.allowedModels && !policy.allowedModels.includes(model)) {
      pushRejection(rejected, 'model', 'model_not_allowed', `model "${model}" is not allowed`)
    } else {
      overrides.model = model
    }
  }
  if (raw.reasoning !== undefined) {
    const reasoning = nonEmptyString(raw.reasoning)
    const byModel = policy.allowedReasoningByModel
    const effective = overrides.model ?? nonEmptyString(policy.defaultModel)
    const supported =
      byModel && effective && Object.hasOwn(byModel, effective) ? byModel[effective] : undefined
    if (!reasoning) {
      pushRejection(rejected, 'reasoning', 'invalid_value', 'reasoning must be a non-empty string')
    } else if (
      byModel !== undefined &&
      (!Array.isArray(supported) || !supported.includes(reasoning))
    ) {
      pushRejection(
        rejected,
        'reasoning',
        'reasoning_not_allowed',
        effective ? `unsupported for "${effective}"` : 'model required when reasoning is restricted'
      )
    } else {
      overrides.reasoning = reasoning
    }
  }
  if (raw.timeoutMinutes !== undefined) {
    const rawMax = finiteCap(policy.maxTimeoutMinutes)
    const maxMin =
      rawMax === undefined
        ? MAX_RUN_TIMEOUT_MINUTES
        : Math.max(0, Math.min(MAX_RUN_TIMEOUT_MINUTES, Math.floor(rawMax)))
    const minutes = raw.timeoutMinutes
    if (
      typeof minutes !== 'number' ||
      !Number.isSafeInteger(minutes) ||
      minutes < 1 ||
      minutes > maxMin
    ) {
      pushRejection(rejected, 'timeoutMinutes', 'invalid_value', `must be integer 1..${maxMin}`)
    } else {
      overrides.timeoutMinutes = minutes
    }
  }
  if (raw.budgetUsd !== undefined) {
    const budgetUsd = validateBudget(raw.budgetUsd, policy, rejected)
    if (budgetUsd !== undefined) {
      overrides.budgetUsd = budgetUsd
    }
  }
  if (raw.webSearch !== undefined) {
    if (raw.webSearch === false) {
      overrides.webSearch = false
    } else {
      const widens = raw.webSearch === true
      pushRejection(
        rejected,
        'webSearch',
        widens ? 'widens_web_search' : 'invalid_value',
        widens ? 'webSearch may only be set to false' : 'webSearch must be false'
      )
    }
  }
  return { overrides, rejected, ok: rejected.length === 0 }
}

/** Strict wrapper over `sanitizeBotRunOverrides` that throws when any field is rejected. */
export function parseBotRunOverrides(
  raw: unknown,
  policy: BotCapabilityPolicy = {}
): BotRunOverride {
  const result = sanitizeBotRunOverrides(raw, policy)
  if (!result.ok) {
    throw new BotRunPolicyError(
      result.rejected[0]?.message ?? 'Invalid run overrides',
      result.rejected
    )
  }
  return result.overrides
}

/** Formats `CERUDEN_TURN_DEADLINE` as an ISO-8601 UTC timestamp, or undefined when unset. */
export function formatTurnDeadlineIso(
  timeoutMinutes: number | undefined,
  nowMs: number = Date.now()
): string | undefined {
  if (
    timeoutMinutes === undefined ||
    !Number.isFinite(timeoutMinutes) ||
    timeoutMinutes <= 0 ||
    !Number.isFinite(nowMs) ||
    Math.abs(nowMs) > MAX_DATE_MS
  ) {
    return undefined
  }
  const deadlineMs = nowMs + timeoutMinutes * MS_PER_MINUTE
  return Number.isFinite(deadlineMs) && Math.abs(deadlineMs) <= MAX_DATE_MS
    ? new Date(deadlineMs).toISOString()
    : undefined
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Computes a deterministic, order-independent SHA-256 hex digest of a bot's soul and skills. */
export async function computeBotBundleHash(
  soul: string,
  skills: readonly BotBundleSkill[] | Readonly<Record<string, string>>
): Promise<string> {
  const entries: [string, string][] = Array.isArray(skills)
    ? skills.map((skill) => [skill.name, skill.content])
    : Object.entries(skills)
  entries.sort((l, r) => byCodeUnit(l[0], r[0]) || byCodeUnit(l[1], r[1]))
  const bytes = new Uint8Array(
    new TextEncoder().encode(JSON.stringify([BUNDLE_HASH_VERSION, soul, entries]))
  )
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
