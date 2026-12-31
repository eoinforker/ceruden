// Soft-gate daily & per-bot USD budget caps, bounded UTC day-splitting, aborted usage estimation,
// and an in-memory integer micro-dollar spend ledger.

export const UTC_DAY_MS = 86_400_000
export const DEFAULT_BYTES_PER_TOKEN = 4
export const MAX_SPREAD_DAYS = 3660

const MAX_DATE_MS = 8.64e15
const MIN_BYTES_PER_TOKEN = 1e-6
const MICRO_USD = 1_000_000
const MICRO_USD_BIG = 1_000_000n
const MAX_SAFE_MICRO_INPUT = Number.MAX_SAFE_INTEGER / MICRO_USD
const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER)

export type BudgetScope = 'global' | 'bot'
export type DaySpendSlice = { day: string; usd: number }

export type BudgetLimits = {
  globalDailyUsd?: number | null
  defaultBotDailyUsd?: number | null
  perBotDailyUsd?: Readonly<Record<string, number>>
}

export type BudgetGateDecision =
  | { allowed: true }
  | {
      allowed: false
      reason: 'budget'
      scope: BudgetScope
      spentUsd: number
      limitUsd: number
      day: string
    }

export type AbortedUsageInput = {
  requestBytes: number
  inputUsdPerMillion: number
  bytesPerToken?: number
  responseBytes?: number
  outputUsdPerMillion?: number
}

const isValidDateMs = (ms: number): boolean => Number.isFinite(ms) && Math.abs(ms) <= MAX_DATE_MS
const nonNegative = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0)
const validCap = (value: number | null | undefined): number | null =>
  value === undefined || value === null ? null : Number.isFinite(value) && value >= 0 ? value : 0
const exceedsCap = (spent: number, limit: number): boolean =>
  !Number.isFinite(spent) || spent >= limit

function toMicroUsd(usd: number): bigint {
  const safe = nonNegative(usd)
  return safe <= MAX_SAFE_MICRO_INPUT
    ? BigInt(Math.round(safe * MICRO_USD))
    : BigInt(Math.round(safe)) * MICRO_USD_BIG
}

function fromMicroUsd(micro: bigint): number {
  if (micro <= MAX_SAFE_BIG) {
    return Number(micro) / MICRO_USD
  }
  return Number(micro / MICRO_USD_BIG) + Number(micro % MICRO_USD_BIG) / MICRO_USD
}

/** Returns the UTC calendar date key (`YYYY-MM-DD`) formatted from UTC parts (safe for 5+ digit years). */
export function utcDayKey(atMs: number | Date): string {
  const ms = atMs instanceof Date ? atMs.getTime() : atMs
  if (!isValidDateMs(ms)) {
    throw new RangeError(`Invalid UTC timestamp: ${String(atMs)}`)
  }
  const date = new Date(ms)
  const year = date.getUTCFullYear()
  const y = year < 0 ? `-${String(-year).padStart(4, '0')}` : String(year).padStart(4, '0')
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const day = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Splits a USD cost proportionally across UTC days spanned by `[startMs, endMs)`, capped at `MAX_SPREAD_DAYS`. */
export function spreadOverDays(usd: number, startMs: number, endMs: number): DaySpendSlice[] {
  if (!isValidDateMs(startMs) || !isValidDateMs(endMs)) {
    return []
  }
  const safeUsd = nonNegative(usd)
  if (!(endMs > startMs)) {
    return [{ day: utcDayKey(startMs), usd: safeUsd }]
  }
  const maxEnd = (Math.floor(startMs / UTC_DAY_MS) + MAX_SPREAD_DAYS) * UTC_DAY_MS
  const clampedEnd = Math.min(endMs, maxEnd, MAX_DATE_MS)
  const totalMs = clampedEnd - startMs
  const slices: DaySpendSlice[] = []
  let allocated = 0
  for (let cursor = startMs; cursor < clampedEnd;) {
    const segmentEnd = Math.min(clampedEnd, (Math.floor(cursor / UTC_DAY_MS) + 1) * UTC_DAY_MS)
    const sliceUsd =
      segmentEnd < clampedEnd
        ? safeUsd * ((segmentEnd - cursor) / totalMs)
        : Math.max(0, safeUsd - allocated)
    allocated += sliceUsd
    slices.push({ day: utcDayKey(cursor), usd: sliceUsd })
    cursor = segmentEnd
  }
  return slices
}

/** Conservative USD fallback when a request aborts before the provider reports token usage. */
export function estimateAbortedUsageUsd(input: AbortedUsageInput): number {
  const rawBpt = nonNegative(input.bytesPerToken ?? 0)
  const bpt = rawBpt > 0 ? Math.max(MIN_BYTES_PER_TOKEN, rawBpt) : DEFAULT_BYTES_PER_TOKEN
  const inTokens = Math.ceil(nonNegative(input.requestBytes) / bpt)
  const outTokens = Math.ceil(nonNegative(input.responseBytes ?? 0) / bpt)
  const inRate = nonNegative(input.inputUsdPerMillion)
  const outRate = nonNegative(input.outputUsdPerMillion ?? 0)
  const inUsd = inRate === 0 ? 0 : (inTokens / MICRO_USD) * inRate
  const outUsd = outRate === 0 ? 0 : (outTokens / MICRO_USD) * outRate
  const total = inUsd + outUsd
  return Number.isFinite(total) ? total : 0
}

/** Resolves the effective daily USD cap for a bot, or null when uncapped (non-finite fails closed to 0). */
export function resolveBotDailyCapUsd(limits: BudgetLimits, botId: string): number | null {
  const override =
    limits.perBotDailyUsd && Object.hasOwn(limits.perBotDailyUsd, botId)
      ? limits.perBotDailyUsd[botId]
      : undefined
  return validCap(override !== undefined ? override : limits.defaultBotDailyUsd)
}

/** Soft-gate check for starting a new turn under global and per-bot daily caps. */
export function evaluateBudgetGate(
  limits: BudgetLimits,
  spent: { globalUsd: number; botUsd: number },
  botId: string,
  day: string
): BudgetGateDecision {
  const globalLimit = validCap(limits.globalDailyUsd)
  if (globalLimit !== null && exceedsCap(spent.globalUsd, globalLimit)) {
    return {
      allowed: false,
      reason: 'budget',
      scope: 'global',
      spentUsd: spent.globalUsd,
      limitUsd: globalLimit,
      day
    }
  }
  const botLimit = resolveBotDailyCapUsd(limits, botId)
  if (botLimit !== null && exceedsCap(spent.botUsd, botLimit)) {
    return {
      allowed: false,
      reason: 'budget',
      scope: 'bot',
      spentUsd: spent.botUsd,
      limitUsd: botLimit,
      day
    }
  }
  return { allowed: true }
}

/** In-memory UTC daily spend ledger backed by integer micro-dollars to avoid float drift. */
export class DailySpendLedger {
  private readonly totalsByDay = new Map<string, bigint>()
  private readonly botsByDay = new Map<string, Map<string, bigint>>()

  record(botId: string, usd: number, atMs: number = Date.now()): void {
    const amount = nonNegative(usd)
    if (amount > 0 && isValidDateMs(atMs)) {
      const micro = toMicroUsd(amount)
      if (micro > 0n) {
        this.addMicro(botId, utcDayKey(atMs), micro)
      }
    }
  }

  recordSpan(botId: string, usd: number, startMs: number, endMs: number): void {
    const amount = nonNegative(usd)
    if (amount === 0) {
      return
    }
    let cumulativeUsd = 0
    let prevMicro = 0n
    for (const slice of spreadOverDays(amount, startMs, endMs)) {
      cumulativeUsd = Math.min(amount, cumulativeUsd + slice.usd)
      const nextMicro = toMicroUsd(cumulativeUsd)
      const delta = nextMicro - prevMicro
      prevMicro = nextMicro
      if (delta > 0n) {
        this.addMicro(botId, slice.day, delta)
      }
    }
  }

  spentGlobal(dayOrMs: string | number = Date.now()): number {
    const day = typeof dayOrMs === 'string' ? dayOrMs : utcDayKey(dayOrMs)
    return fromMicroUsd(this.totalsByDay.get(day) ?? 0n)
  }

  spentForBot(botId: string, dayOrMs: string | number = Date.now()): number {
    const day = typeof dayOrMs === 'string' ? dayOrMs : utcDayKey(dayOrMs)
    return fromMicroUsd(this.botsByDay.get(day)?.get(botId) ?? 0n)
  }

  private addMicro(botId: string, day: string, micro: bigint): void {
    this.totalsByDay.set(day, (this.totalsByDay.get(day) ?? 0n) + micro)
    const perBot = this.botsByDay.get(day) ?? new Map<string, bigint>()
    if (!this.botsByDay.has(day)) {
      this.botsByDay.set(day, perBot)
    }
    perBot.set(botId, (perBot.get(botId) ?? 0n) + micro)
  }
}
