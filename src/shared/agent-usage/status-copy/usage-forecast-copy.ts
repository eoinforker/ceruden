import type { UsageForecast } from '../rate-limits/usage-forecast'
import type { UsageCopyTranslate } from './usage-copy-translate'

const SPARE_WORTH_NAMING_PERCENT = 5

export function formatUsageForecast(
  forecast: UsageForecast,
  duration: string | null,
  t: UsageCopyTranslate
): string | null {
  if (forecast.kind === 'runs-out') {
    return duration === null
      ? null
      : t('usage.forecast.runsOut', 'At this pace, runs out in {{duration}}', { duration })
  }
  return forecast.sparePercent < SPARE_WORTH_NAMING_PERCENT
    ? t('usage.forecast.lasts', 'At this pace, just lasts until the reset')
    : t('usage.forecast.spare', 'At this pace, {{percent}}% left at the reset', {
        percent: forecast.sparePercent
      })
}
