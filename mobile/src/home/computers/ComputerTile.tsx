import { Ellipsis, Plus } from 'lucide-react-native'
import { Pressable, Text, View } from 'react-native'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { radii, spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { homeListStylesSheet } from '../home-list-styles'
import { ComputerPicture } from './ComputerPicture'
import { useComputerShape } from './use-computer-shape'
import { useComputerSummary, type ComputerSummaryInput } from './use-computer-summary'

const PICTURE_HEIGHT = 80
/** A tile with a name and two lines under its picture. */
export const COMPUTER_TILE_HEIGHT = 178

/** One paired computer: tap it to go in, its ⋯ (or a long press) for everything else. */
export function ComputerTile({
  onPress,
  onOpenActions,
  ...input
}: ComputerSummaryInput & { onPress: () => void; onOpenActions: () => void }) {
  const styles = useThemedStyles(stylesSheet)
  const listStyles = useThemedStyles(homeListStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const summary = useComputerSummary(input)
  const shape = useComputerShape(input.host)
  const optionsLabel = t('components.hostCard.hostActions', 'Actions for {{title}}', {
    title: summary.title
  })
  // Connected, how comes first and what is on it has the full width; otherwise what is wrong, then what to do.
  const first = summary.routeLabel ?? summary.statusLine
  const second = summary.routeLabel
    ? (summary.details[0]?.text ?? summary.statusLine)
    : (summary.details[0]?.text ?? summary.machineLine)
  return (
    <View style={styles.tile}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={summary.accessibilityLabel}
        accessibilityActions={[{ name: 'longpress', label: optionsLabel }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'longpress') {
            onOpenActions()
          }
        }}
        style={({ pressed }) => [styles.press, pressed && listStyles.rowPressed]}
        onPress={onPress}
        onLongPress={onOpenActions}
        delayLongPress={400}
      >
        <View style={styles.picture}>
          <ComputerPicture
            shape={shape}
            hostId={input.host.id}
            height={PICTURE_HEIGHT}
            asleep={!summary.connected}
          />
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {summary.title}
        </Text>
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: summary.dotColor }]} />
          <Text
            style={[styles.line, { color: summary.statusColor }]}
            numberOfLines={summary.connected ? 1 : 2}
          >
            {first}
          </Text>
        </View>
        {second ? (
          <Text style={styles.line} numberOfLines={summary.connected ? 1 : 2}>
            {second}
          </Text>
        ) : null}
      </Pressable>
      {summary.needsYou > 0 ? (
        <View style={[listStyles.countBadge, styles.badge]} pointerEvents="none">
          <Text style={listStyles.countBadgeText}>{summary.needsYou}</Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={optionsLabel}
        onPress={onOpenActions}
        style={({ pressed }) => [styles.more, pressed && listStyles.rowPressed]}
      >
        <Ellipsis size={18} color={colors.textSecondary} />
      </Pressable>
    </View>
  )
}

/** Fills the slot beside a last odd tile, or a row of its own. */
export function PairComputerTile({ wide, onPress }: { wide: boolean; onPress: () => void }) {
  const styles = useThemedStyles(stylesSheet)
  const listStyles = useThemedStyles(homeListStylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.pair,
        wide ? styles.pairWide : styles.pairTile,
        pressed && listStyles.rowPressed
      ]}
    >
      <Plus size={wide ? 18 : 22} color={colors.accentBlue} />
      <Text style={styles.pairText}>{t('home.computers.pairComputer', 'Pair a computer')}</Text>
    </Pressable>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  tile: {
    flex: 1,
    minHeight: COMPUTER_TILE_HEIGHT,
    backgroundColor: colors.sheetGroup,
    borderRadius: radii.surface,
    overflow: 'hidden'
  },
  press: { flex: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  picture: { alignItems: 'center', paddingTop: spacing.lgx, paddingBottom: spacing.sm },
  name: { ...type.rowTitle, fontWeight: '600', color: colors.textPrimary },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xsm,
    marginTop: spacing.xxs
  },
  dot: { width: 7, height: 7, borderRadius: radii.pill },
  line: { ...type.meta, flexShrink: 1, color: colors.textMuted },
  badge: { position: 'absolute', top: spacing.md, left: spacing.md },
  more: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 44,
    height: 44,
    borderRadius: radii.surface,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pair: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radii.surface,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderSubtle
  },
  pairTile: { minHeight: COMPUTER_TILE_HEIGHT },
  pairWide: { minHeight: 52, flexDirection: 'row' },
  pairText: { ...type.rowSubtitle, fontWeight: '500', color: colors.accentBlue }
}))
