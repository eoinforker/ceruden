import { ChevronDown, ChevronRight, WifiOff } from 'lucide-react-native'
import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'
import { PressWash } from '../components/list/PressWash'
import { homeListStylesSheet } from '../home/home-list-styles'
import { OFTEN_OFFLINE_HOURS_PER_DAY, type TriageUndoBanner } from '../home/triage'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { feedback, spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

const COMPACT_HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 } as const

export function MobileAgentTriageShelf(props: {
  label: string
  count: number
  expanded: boolean
  separateFirst: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const accessible = `${props.label}, ${String(props.count)}`
  return (
    <>
      {props.separateFirst ? (
        <View style={[homeListStyles.separator, homeListStyles.fullSeparator]} />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessible}
        accessibilityState={{ expanded: props.expanded }}
        style={styles.shelfHeader}
        onPress={props.onToggle}
      >
        {({ pressed }) => (
          <>
            {pressed ? <PressWash /> : null}
            {props.expanded ? (
              <ChevronDown size={14} color={colors.textMuted} />
            ) : (
              <ChevronRight size={14} color={colors.textMuted} />
            )}
            <Text style={styles.shelfLabel} numberOfLines={1}>
              {props.label}
            </Text>
            <Text style={styles.shelfCount} numberOfLines={1}>
              {props.count}
            </Text>
          </>
        )}
      </Pressable>
      {props.expanded ? props.children : null}
    </>
  )
}

export function MobileAgentTriageUndoBar(props: {
  banner: TriageUndoBanner
  separateFirst: boolean
  onUndo: () => void
}) {
  const t = useMobileTranslation()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const title = props.banner.label
  const message =
    props.banner.action === 'snooze'
      ? title
        ? t('agents.triage.snoozedNamed', 'Snoozed {{title}}', { title })
        : t('agents.triage.snoozedToast', 'Thread snoozed')
      : title
        ? t('agents.triage.settledNamed', 'Settled {{title}}', { title })
        : t('agents.triage.settledToast', 'Thread settled')
  const undoLabel = t('agents.triage.undo', 'Undo')
  return (
    <>
      {props.separateFirst ? (
        <View style={[homeListStyles.separator, homeListStyles.fullSeparator]} />
      ) : null}
      <View accessibilityLiveRegion="polite" style={styles.undoBar}>
        <Text style={styles.undoMessage} numberOfLines={1}>
          {message}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={undoLabel}
          hitSlop={COMPACT_HIT_SLOP}
          style={({ pressed }) => [styles.undoButton, pressed && styles.pressed]}
          onPress={props.onUndo}
        >
          <Text style={styles.undoLabel}>{undoLabel}</Text>
        </Pressable>
      </View>
    </>
  )
}

export function MobileAgentLaptopQuietNotice(props: {
  names: readonly string[]
  separateFirst: boolean
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const first = props.names[0]
  if (!first) {
    return null
  }
  const text =
    props.names.length === 1
      ? t(
          'agents.triage.laptopQuietOne',
          '{{desktop}} averages under {{hours}}h/day, offline alerts quieted',
          { desktop: first, hours: OFTEN_OFFLINE_HOURS_PER_DAY }
        )
      : t(
          'agents.triage.laptopQuietOther',
          '{{count}} computers average under {{hours}}h/day, offline alerts quieted',
          { count: props.names.length, hours: OFTEN_OFFLINE_HOURS_PER_DAY }
        )
  return (
    <>
      {props.separateFirst ? (
        <View style={[homeListStyles.separator, homeListStyles.fullSeparator]} />
      ) : null}
      <View style={styles.quietRow} accessible accessibilityLabel={text}>
        <WifiOff size={12} color={colors.textMuted} />
        <Text style={styles.quietText} numberOfLines={1}>
          {text}
        </Text>
      </View>
    </>
  )
}

export function MobileAgentTriageFooter(props: {
  hasActive: boolean
  snoozedCount: number
  settledCount: number
  snoozedOpen: boolean
  settledOpen: boolean
  onToggleSnoozed: () => void
  onToggleSettled: () => void
  renderSnoozed: () => ReactNode
  renderSettled: () => ReactNode
  undoBanner: TriageUndoBanner | null
  onUndo: () => void
  quietHostNames: readonly string[]
}) {
  const t = useMobileTranslation()
  if (
    props.snoozedCount === 0 &&
    props.settledCount === 0 &&
    props.undoBanner === null &&
    props.quietHostNames.length === 0
  ) {
    return null
  }
  const beforeSettled = props.hasActive || props.snoozedCount > 0
  const beforeQuiet = beforeSettled || props.settledCount > 0
  const beforeUndo = beforeQuiet || props.quietHostNames.length > 0
  return (
    <>
      {props.snoozedCount > 0 ? (
        <MobileAgentTriageShelf
          label={t('agents.triage.snoozedShelf', 'Snoozed')}
          count={props.snoozedCount}
          expanded={props.snoozedOpen}
          separateFirst={props.hasActive}
          onToggle={props.onToggleSnoozed}
        >
          {props.renderSnoozed()}
        </MobileAgentTriageShelf>
      ) : null}
      {props.settledCount > 0 ? (
        <MobileAgentTriageShelf
          label={t('agents.triage.settledShelf', 'Settled')}
          count={props.settledCount}
          expanded={props.settledOpen}
          separateFirst={beforeSettled}
          onToggle={props.onToggleSettled}
        >
          {props.renderSettled()}
        </MobileAgentTriageShelf>
      ) : null}
      {props.quietHostNames.length > 0 ? (
        <MobileAgentLaptopQuietNotice names={props.quietHostNames} separateFirst={beforeQuiet} />
      ) : null}
      {props.undoBanner ? (
        <MobileAgentTriageUndoBar
          banner={props.undoBanner}
          separateFirst={beforeUndo}
          onUndo={props.onUndo}
        />
      ) : null}
    </>
  )
}

const stylesSheet = themedStyleSheet((colors, scheme) => ({
  shelfHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.sheetGroup
  },
  shelfLabel: { ...type.meta, fontWeight: '500', color: colors.textSecondary, flex: 1 },
  shelfCount: { ...type.meta, color: colors.textMuted },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 44,
    marginHorizontal: spacing.md,
    marginVertical: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.textPrimary,
    ...(scheme === 'light'
      ? {
          shadowColor: '#161410',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.14,
          shadowRadius: 16,
          elevation: 4
        }
      : {})
  },
  undoMessage: { ...type.meta, fontWeight: '500', color: colors.bgBase, flex: 1 },
  undoButton: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: 999
  },
  undoLabel: { ...type.meta, fontWeight: '700', color: colors.bgBase },
  quietRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsm,
    minHeight: 38,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.sheetGroup
  },
  quietText: { ...type.meta, color: colors.textMuted, flex: 1 },
  pressed: { opacity: feedback.pressedOpacity }
}))
