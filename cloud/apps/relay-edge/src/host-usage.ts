// Daily byte allowances: one per computer without an account, kept in the host's object, and one for
// the whole service, kept the same way in a single object of its own (SERVICE_USAGE_OBJECT).
import { RELAY_PHONE_CLOSE_REASON } from '../../../packages/relay-contract/src/close-codes'

export const HOST_USAGE_KEY = 'dailyUsage'
// Host ids are 16 characters, so this name is never a computer's.
export const SERVICE_USAGE_OBJECT = 'service-usage'
// The subject of a token this Worker minted for a computer that has no account (host-token.ts).
export const HOST_PRINCIPAL_PREFIX = 'host-'
// Every frame costs at least this much of the allowance: a flood of tiny ones is what costs money.
const FRAME_COST_BYTES = 1024
// How long a host's object trusts its last look at the service's allowance.
export const SERVICE_CHECK_MS = 60_000
export const DAILY_LIMIT_REASON = RELAY_PHONE_CLOSE_REASON.DAILY_LIMIT
// How much a splice forwards before telling the host's object: at most this per phone goes uncounted
// until its next report, and a full 2 GiB day costs about 500 small writes.
export const USAGE_REPORT_BYTES = 4 * 1024 * 1024
const DAY_MS = 24 * 60 * 60 * 1000

export type DailyUsage = { day: number; bytes: number }

export function isAccountFreeHost(userId: string): boolean {
  return userId.startsWith(HOST_PRINCIPAL_PREFIX)
}

export function chargedBytes(bytes: number, frames: number): number {
  return bytes + frames * FRAME_COST_BYTES
}

export function usageToday(stored: DailyUsage | undefined, now: number): DailyUsage {
  const day = Math.floor(now / DAY_MS)
  return stored?.day === day ? stored : { day, bytes: 0 }
}

// Early-warning percentage of SERVICE_DAILY_BYTES before the hard cap disconnects phones.
export const SERVICE_USAGE_WARN_PCT = 75

export function usageResetAt(usage: DailyUsage): number {
  return (usage.day + 1) * DAY_MS
}

export function serviceUsagePct(bytes: number, limit: number): number {
  return limit > 0 ? (100 * bytes) / limit : 0
}

export function isServiceUsageWarning(bytes: number, limit: number, warnPct = SERVICE_USAGE_WARN_PCT): boolean {
  return limit > 0 && warnPct > 0 && serviceUsagePct(bytes, limit) >= warnPct
}

export function serviceUsageTransition(
  previousBytes: number,
  nextBytes: number,
  limit: number,
  warnPct = SERVICE_USAGE_WARN_PCT
): { crossedWarn: boolean; crossedLimit: boolean; utilizationPct: number } {
  const utilizationPct = Math.round(serviceUsagePct(nextBytes, limit) * 10) / 10
  return {
    crossedWarn: !isServiceUsageWarning(previousBytes, limit, warnPct) && isServiceUsageWarning(nextBytes, limit, warnPct),
    crossedLimit: limit > 0 && previousBytes < limit && nextBytes >= limit,
    utilizationPct
  }
}
