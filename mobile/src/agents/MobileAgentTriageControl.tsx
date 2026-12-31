import { Check } from 'lucide-react-native'
import { Pressable, Text } from 'react-native'
import type { SwipeRowAction } from '../components/list/SwipeRowActions'
import type { ThreadTriageState } from '../home/triage'
import type { Translate } from '../i18n/mobile-i18n'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { feedback, radii, spacing, type, type MobilePalette } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

const COMPACT_HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const

export function buildTriageSwipeAction(
  mode: ThreadTriageState | undefined,
  onPress: () => void,
  colors: MobilePalette,
  t: Translate
): SwipeRowAction | undefined {
  if (mode === 'active') {
    return {
      label: t('agents.triage.settle', 'Settle'),
      accessibilityLabel: t('agents.triage.settleRow', 'Settle thread'),
      icon: Check,
      background: colors.mergeGreen,
      foreground: colors.onMergeGreen,
      onPress
    }
  }
  if (mode === 'snoozed' || mode === 'settled') {
    const label =
      mode === 'snoozed'
        ? t('agents.triage.unsnooze', 'Wake')
        : t('agents.triage.restore', 'Restore')
    return {
      label,
      accessibilityLabel: label,
      icon: Check,
      background: colors.accentBlue,
      foreground: colors.onAccent,
      onPress
    }
  }
  return undefined
}

export function MobileAgentTriageControl(props: {
  mode: ThreadTriageState
  title: string
  onPress: () => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const isActive = props.mode === 'active'
  const actionLabel = isActive
    ? t('agents.triage.settleNamed', 'Settle {{title}}', { title: props.title })
    : props.mode === 'snoozed'
      ? t('agents.triage.unsnoozeNamed', 'Wake {{title}}', { title: props.title })
      : t('agents.triage.restoreNamed', 'Restore {{title}}', { title: props.title })
  const pillText =
    props.mode === 'snoozed'
      ? t('agents.triage.unsnooze', 'Wake')
      : t('agents.triage.restore', 'Restore')
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={actionLabel}
      hitSlop={COMPACT_HIT_SLOP}
      style={({ pressed }) => [
        isActive ? styles.settleButton : styles.restorePill,
        pressed && styles.pressed
      ]}
      onPress={(event) => {
        event.stopPropagation()
        props.onPress()
      }}
    >
      {isActive ? (
        <Check size={13} color={colors.textSecondary} />
      ) : (
        <Text style={styles.restoreText} numberOfLines={1}>
          {pillText}
        </Text>
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  settleButton: {
    width: 24,
    height: 24,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.choiceBorder
  },
  restorePill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.translucentFill
  },
  restoreText: { ...type.meta, fontWeight: '500', color: colors.textSecondary },
  pressed: { opacity: feedback.pressedOpacity }
}))
