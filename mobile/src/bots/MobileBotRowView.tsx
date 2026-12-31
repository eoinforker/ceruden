import type React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { BotSearchRange } from '../../../src/shared/bots/bot-sidebar-search'
import { BoldMatches } from './MobileBotPreviewMatches'
import { MotionView } from '../components/motion/css-transition'
import { pressFeedbackStyle } from '../components/controls/press-feedback'
import { useReduceMotion } from '../platform/accessibility/use-reduced-motion'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useMobileColors } from '../theme/use-mobile-color-scheme'

export const HOME_BOT_PICTURE = 48
export const HOME_BOT_ROW_HEIGHT = 76

/** The Bots list's row, a bot's or a group's: picture, name, then its newest line and how long ago. */
export function MobileBotRowView({
  avatar,
  title,
  unread,
  preview,
  accessibilityContext,
  previewBold,
  asking = false,
  previewLeading = null,
  age,
  active = false,
  dimmed = false,
  divider = false,
  disabled = false,
  onPress,
  onLongPress,
  titleTrailing = null,
  titleMark = null,
  roomy = false,
  accessibilityAction
}: {
  avatar: React.ReactNode
  title: string
  unread: boolean
  preview: string
  /** Extra non-preview text (e.g. server pill and offline status) included in the accessible name. */
  accessibilityContext?: string
  /** Search's matched words in the preview, drawn bold. */
  previewBold?: readonly BotSearchRange[]
  /** The line says what waits on the owner, in the asking colour. */
  asking?: boolean
  /** Drawn before the preview, e.g. a server bot's computer. */
  previewLeading?: React.ReactNode
  age: string | null
  active?: boolean
  dimmed?: boolean
  /** A hairline above it, from its text's edge: the Bots list's rows draw their own, since a
   *  bot's chats and lines under it have none. */
  divider?: boolean
  disabled?: boolean
  onPress: () => void
  onLongPress?: () => void
  titleTrailing?: React.ReactNode
  /** Right after the title, e.g. a shared agent's people mark. */
  titleMark?: React.ReactNode
  /** Home's size: a 48 pt picture, two lines of preview and the time beside the name. */
  roomy?: boolean
  /** A control inside the row offered as a screen reader action on the row itself. */
  accessibilityAction?: { label: string; run: () => void; expanded: boolean }
}) {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const reduceMotion = useReduceMotion()
  const t = useMobileTranslation()
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={400}
      disabled={disabled}
      accessibilityActions={
        accessibilityAction ? [{ name: 'rowAction', label: accessibilityAction.label }] : undefined
      }
      onAccessibilityAction={
        accessibilityAction
          ? (event) => {
              if (event.nativeEvent.actionName === 'rowAction') {
                accessibilityAction.run()
              }
            }
          : undefined
      }
      accessibilityState={
        accessibilityAction ? { expanded: accessibilityAction.expanded } : undefined
      }
      accessibilityRole="button"
      accessibilityLabel={[
        title,
        accessibilityContext,
        preview,
        unread ? t('bots.chats.unread', 'Unread') : ''
      ]
        .filter(Boolean)
        .join(', ')}
      style={active ? styles.active : undefined}
    >
      {({ pressed }) => (
        <MotionView
          style={[
            styles.row,
            roomy && styles.roomyRow,
            pressFeedbackStyle('row', pressed, { fill: colors.translucentFill, reduceMotion })
          ]}
        >
          {divider ? <View style={[styles.divider, roomy && styles.roomyDivider]} /> : null}
          <View style={styles.avatar}>{avatar}</View>
          <View style={styles.main}>
            <View style={styles.titleRow}>
              <Text
                numberOfLines={1}
                style={[
                  styles.title,
                  titleMark ? styles.titleMarked : null,
                  unread && styles.unread,
                  dimmed && styles.titleDimmed
                ]}
              >
                {title}
              </Text>
              {titleMark ? (
                <>
                  {titleMark}
                  <View style={styles.fill} />
                </>
              ) : null}
              {roomy && age ? <Text style={styles.age}>{age}</Text> : null}
              {titleTrailing}
            </View>
            <View style={styles.activity}>
              {previewLeading}
              <Text
                numberOfLines={roomy ? 2 : 1}
                style={[
                  styles.preview,
                  dimmed && styles.previewDimmed,
                  asking && styles.previewAsking
                ]}
              >
                {previewBold ? <BoldMatches text={preview} ranges={previewBold} /> : preview}
              </Text>
              {age && !roomy ? <Text style={styles.age}>{age}</Text> : null}
            </View>
          </View>
        </MotionView>
      )}
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: 64
  },
  roomyRow: { minHeight: HOME_BOT_ROW_HEIGHT, paddingVertical: spacing.md },
  avatar: { position: 'relative', flexShrink: 0 },
  divider: {
    position: 'absolute',
    top: 0,
    right: 0,
    // The title's edge: the row's padding, the 32 pt picture and its gap.
    left: spacing.lg + 32 + spacing.md,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.separator
  },
  roomyDivider: { left: spacing.lg + HOME_BOT_PICTURE + spacing.md },
  main: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  title: { ...type.rowTitle, flex: 1, fontWeight: '500', color: colors.textPrimary },
  titleMarked: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  fill: { flex: 1 },
  unread: { fontWeight: '600' },
  // Paused or offline: greyer text at full opacity, the line naming the state.
  titleDimmed: { color: colors.textSecondary },
  activity: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxs },
  preview: { ...type.rowSubtitle, flex: 1, color: colors.textSecondary },
  previewDimmed: { color: colors.textMuted },
  previewAsking: { color: colors.agentQuestion },
  age: { ...type.meta, color: colors.textMuted },
  active: { backgroundColor: colors.bgRaised }
}))
