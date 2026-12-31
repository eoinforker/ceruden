import { validResetAt } from './rate-limit-reset-format'
import type { RateLimitWindow } from './rate-limit-types'

export type UsageForecast =
  | { kind: 'runs-out'; at: number }
  | { kind: 'lasts'; sparePercent: number }

const LONGEST_EXACT_WINDOW_MINUTES = 10_080
const MIN_ELAPSED_SHARE = 0.1
// Heavy early use is evidence enough on its own, and the case most worth a warning.
const TELLING_USED_PERCENT = 20
const MIN_USED_PERCENT = 3

/** Where a window ends up if use carries on at its average since the window opened.
 *  Null when that average would be a guess: too early, a stale reading, or a billing month, whose
 *  reported length is only approximate. */
export function forecastUsageWindow(
  window: Pick<RateLimitWindow, 'usedPercent' | 'windowMinutes' | 'resetsAt'>,
  readAt: number,
  now: number
): UsageForecast | null {
  const { usedPercent, windowMinutes } = window
  const resetsAt = validResetAt(window.resetsAt)
  if (
    resetsAt === null ||
    resetsAt <= now ||
    !(windowMinutes > 0 && windowMinutes <= LONGEST_EXACT_WINDOW_MINUTES) ||
    !(usedPercent >= MIN_USED_PERCENT && usedPercent < 100)
  ) {
    return null
  }
  const lengthMs = windowMinutes * 60_000
  const openedAt = resetsAt - lengthMs
  const elapsedMs = readAt - openedAt
  const tooEarly = elapsedMs < lengthMs * MIN_ELAPSED_SHARE && usedPercent < TELLING_USED_PERCENT
  if (tooEarly || elapsedMs <= 0 || elapsedMs > lengthMs) {
    return null
  }
  const emptyAt = openedAt + (elapsedMs * 100) / usedPercent
  if (emptyAt < resetsAt) {
    return emptyAt > now ? { kind: 'runs-out', at: emptyAt } : null
  }
  return {
    kind: 'lasts',
    sparePercent: Math.floor(100 - (usedPercent * lengthMs) / elapsedMs)
  }
}
