import { Text, View } from 'react-native'
import { SquareTerminal } from 'lucide-react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

/** How many terminals run in the workspace, at the row's end; none draws nothing. */
export function WorktreeTerminalCount({ count, trails }: { count: number; trails: boolean }) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  if (count === 0) {
    return null
  }
  return (
    <View
      style={[styles.count, trails && styles.trails]}
      accessibilityLabel={t('worktree.row.runningTerminals', '{{count}} terminals running', {
        count,
        defaultValue_one: '{{count}} terminal running'
      })}
    >
      <SquareTerminal size={13} color={colors.textMuted} />
      <Text style={styles.text}>{count}</Text>
    </View>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  count: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, flexShrink: 0 },
  trails: { marginLeft: 'auto' },
  text: { ...type.meta, color: colors.textMuted, fontVariant: ['tabular-nums'] }
}))
