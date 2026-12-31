import { ActivityIndicator, Text, View } from 'react-native'
import { formatUsageBarValue, usageBarFill } from '../../accounts/usage/UsageBar'
import { useUsagePercentageDisplay } from '../../accounts/usage/usage-percentage-display-preference'
import {
  getUsageBarState,
  getWindowResetLabel,
  getWindowRunOutLabel
} from '../../accounts/usage/usage-selectors'
import type { ProviderRateLimits, RateLimitWindow } from '../../accounts/accounts-snapshot'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { mobileHomeUsageStylesSheet } from './mobile-home-usage-styles'

export function MobileHomeUsageMeter(props: {
  label: string
  limits: ProviderRateLimits | null
  usageWindow: RateLimitWindow | null
  fetching: boolean
  wide?: boolean
  now: number
}) {
  const styles = useThemedStyles(mobileHomeUsageStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const bar = getUsageBarState(props.limits, props.usageWindow, props.fetching)
  const display = useUsagePercentageDisplay()
  const { shown, color } = usageBarFill(bar.usedPercent, bar.unavailable, display, colors)
  const reset = getWindowResetLabel(props.usageWindow, props.now)
  const runOut = getWindowRunOutLabel(props.limits, props.usageWindow, props.now, t)
  const value = formatUsageBarValue(bar.unavailable ? null : shown, display, t)

  return (
    <View
      style={props.wide ? styles.meterStacked : styles.meter}
      accessible
      accessibilityLabel={[props.label, value, reset, runOut].filter(Boolean).join(', ')}
    >
      <Text style={props.wide ? styles.meterLabelWide : styles.meterLabel} numberOfLines={1}>
        {props.label}
      </Text>
      <View style={props.wide ? styles.meterBody : styles.meterBodyBeside}>
        <View style={styles.meterTrackRow}>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: color, width: `${shown ?? 0}%` }]} />
          </View>
          {bar.loading ? (
            <ActivityIndicator
              size="small"
              color={colors.textSecondary}
              style={styles.meterValue}
            />
          ) : (
            <Text style={styles.meterValue}>{value}</Text>
          )}
        </View>
        {reset ? (
          <Text style={styles.reset} numberOfLines={1}>
            {reset}
          </Text>
        ) : null}
        {runOut ? <Text style={styles.reset}>{runOut}</Text> : null}
      </View>
    </View>
  )
}
