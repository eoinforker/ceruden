import { Text, View } from 'react-native'
import { formatPrepaidBalanceSummary } from '../../../../../../src/shared/agent-usage/display/prepaid-balance-format'
import { spentLimitWindowsUntil } from '../../../../../../src/shared/agent-usage/rate-limits/rate-limit-spent-windows'
import { usageBarFill } from '../../../../accounts/usage/UsageBar'
import { useUsagePercentageDisplay } from '../../../../accounts/usage/usage-percentage-display-preference'
import type { ProviderRateLimits } from '../../../../accounts/accounts-snapshot'
import { mobileUsageLimitClock } from '../../../../bots/mobile-usage-limit-copy'
import type { ConnectionState } from '../../../../transport/connection/connection-state'
import type { RpcClient } from '../../../../transport/rpc/rpc-client-contract'
import { intlLocaleFor } from '../../../../i18n/ui-intl-locale'
import { useMobileTranslation, useMobileUiLocale } from '../../../../i18n/use-mobile-translation'
import { spacing, type } from '../../../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../../../theme/themed-styles'
import { useMobileColors } from '../../../../theme/use-mobile-color-scheme'

export type ChatAccountHost = {
  hostId: string | undefined
  client: RpcClient | null
  connState: ConnectionState
}

/** The account's fullest account-wide window as a small meter, then "Out until 3:40 PM" while
 *  it blocks every turn, else "38% used". Model-only windows and usable extra usage never read as out. */
export function AccountUsageLine({
  limits,
  now
}: {
  limits: ProviderRateLimits | null
  now: number
}): React.JSX.Element | null {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const locale = intlLocaleFor(useMobileUiLocale())
  const display = useUsagePercentageDisplay()
  const used = limits
    ? [limits.session, limits.weekly, limits.monthly].reduce((max, window) => {
        const percent = window?.usedPercent
        return typeof percent === 'number' && Number.isFinite(percent) && percent > max
          ? percent
          : max
      }, -1)
    : -1
  if (!limits) {
    return null
  }
  if (used < 0) {
    if (!limits.prepaidBalance) {
      return null
    }
    return (
      <View style={styles.line}>
        <Text style={styles.words}>{formatPrepaidBalanceSummary(limits.prepaidBalance)}</Text>
      </View>
    )
  }
  const { shown, color } = usageBarFill(used, false, display, colors)
  // The phone does not read extra usage's balance, so any enabled overage keeps "Out until" off.
  const extra = limits.extraUsage
  const overage = typeof extra === 'object' && extra !== null && 'enabled' in extra && extra.enabled
  const spentUntil = overage
    ? undefined
    : spentLimitWindowsUntil([limits.session, limits.weekly, limits.monthly], Infinity)
  const words =
    typeof spentUntil === 'number' && spentUntil > now
      ? t('chat.usageLimit.accountOutUntil', 'Out until {{time}}', {
          time: mobileUsageLimitClock(spentUntil, now, locale)
        })
      : display === 'remaining'
        ? t('accounts.usage.percentLeft', '{{value}}% left', { value: shown })
        : t('chat.usageLimit.accountPercentUsed', '{{value}}% used', { value: shown })
  return (
    <View style={styles.line}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${shown ?? 0}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.words}>{words}</Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs
  },
  track: {
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.translucentFill,
    overflow: 'hidden'
  },
  fill: { height: '100%', borderRadius: 2 },
  words: { ...type.meta, color: colors.textMuted }
}))
