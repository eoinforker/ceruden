import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { Plus } from 'lucide-react-native'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import type { AgentListRow } from '../agents/agent-list-rows'
import { MobileAgentListRows, type AgentListRowHandlers } from '../agents/MobileAgentListRows'
import { PressWash } from '../components/list/PressWash'
import { ArrivalFade } from '../components/motion/ArrivalFade'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import type { HostProfile } from '../host-catalog/host-profile'
import { useReduceMotion } from '../platform/accessibility/use-reduced-motion'
import { HOME_BOT_PICTURE } from '../bots/MobileBotRowView'
import { spacing, type } from '../theme/mobile-theme'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { areStructurallyEqual } from '../worktree/catalog/structural-equality'
import { recordFeedPreviewLayout } from './feed-preview-layout'
import { homeListStylesSheet } from './home-list-styles'
import { MobileHomeSectionHeading } from './MobileHomeSectionHeading'

// Enough to act on without pushing Desktops off the first screen; the Agents tab has the rest.
export const ACTIVE_ROWS_SHOWN = 3
// An agent row with its preview line: the height "Nothing running" keeps.
export const ACTIVE_ROW_HEIGHT = 82

type ActiveAgentsProps = {
  handlers: AgentListRowHandlers
  rows: readonly AgentListRow[]
  hosts: readonly HostProfile[]
  /** No section sits above it. */
  first: boolean
  /** A computer's first read is still out. */
  pending: boolean
  /** Fills the rows not in yet while pending; a card of its own when no row is. */
  placeholder: ReactNode
  onSeeAll: () => void
  /** Offered while nothing runs; absent when no computer is connected. */
  onStart?: () => void
}

/**
 * Feed's short list of agents waiting on the user or working, those waiting first. While a computer's
 * first read is out, placeholders keep the rows' room; once every read is in it shows the rows, or one
 * "Nothing running" row, so Computers below never move.
 */
export const MobileHomeActiveAgents = memo(function MobileHomeActiveAgents(
  props: ActiveAgentsProps
) {
  const t = useMobileTranslation()
  const styles = useThemedStyles(homeListStylesSheet)
  const ownStyles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const reduceMotion = useReduceMotion()
  const { width, fontScale } = useWindowDimensions()
  const shown = props.rows.slice(0, ACTIVE_ROWS_SHOWN)
  // Rows that land in a placeholder's room fade in; rows Home already had at launch just draw.
  const [arriving] = useState(props.rows.length === 0 && props.pending)
  const count = props.rows.length
  const shownCount = shown.length
  const shownKeys = JSON.stringify(shown.map((row) => row.key))
  const { keys, heights, onRowLayout } = useShownRowHeights(shownKeys)
  useEffect(() => {
    if (props.pending || keys !== shownKeys) {
      return
    }
    recordFeedPreviewLayout({ active: { count: shownCount, heights, width, fontScale } })
  }, [props.pending, keys, heights, shownKeys, shownCount, width, fontScale])
  const settled = !props.pending && count > 0
  const rows =
    shown.length > 0 ? (
      <ArrivalFade animate={arriving && !reduceMotion}>
        <MobileAgentListRows
          rows={shown}
          footer="workspace"
          nameDesktop={props.hosts.length > 1}
          hosts={props.hosts}
          handlers={props.handlers}
          staleStateEmpty
          onRowLayout={onRowLayout}
        />
      </ArrivalFade>
    ) : null
  return (
    <>
      <MobileHomeSectionHeading
        title={t('home.activeAgents.heading', 'Active')}
        count={settled ? count : undefined}
        aside={settled ? t('home.activeAgents.seeAll', 'See all agents') : undefined}
        onAsidePress={settled ? props.onSeeAll : undefined}
        first={props.first}
      />
      {props.pending && shown.length === 0 ? (
        props.placeholder
      ) : (
        <View style={styles.group}>
          {rows ?? (
            <Pressable
              style={ownStyles.empty}
              disabled={!props.onStart}
              accessibilityRole={props.onStart ? 'button' : undefined}
              onPress={props.onStart}
            >
              {({ pressed }) => (
                <>
                  {pressed ? <PressWash /> : null}
                  <View style={ownStyles.plus}>
                    <Plus size={22} color={props.onStart ? colors.accentBlue : colors.textMuted} />
                  </View>
                  <View style={ownStyles.words}>
                    <Text style={ownStyles.emptyText} numberOfLines={1}>
                      {t('home.activeAgents.nothingRunning', 'Nothing running')}
                    </Text>
                    {props.onStart ? (
                      <Text style={ownStyles.startText} numberOfLines={1}>
                        {t('home.activeAgents.start', 'Start an agent')}
                      </Text>
                    ) : null}
                  </View>
                </>
              )}
            </Pressable>
          )}
          {props.pending ? props.placeholder : null}
        </View>
      )}
    </>
  )
}, areActivePropsEqual)

type ShownHeights = { keys: string; heights: readonly number[] }

/** The shown rows' drawn heights in order, committed only once every current row has one. */
function useShownRowHeights(shownKeys: string) {
  const order = useRef<readonly string[]>([])
  const heights = useRef(new Map<string, number>())
  const [measured, setMeasured] = useState<ShownHeights>({ keys: '', heights: [] })
  const commit = useCallback(() => {
    const all: number[] = []
    for (const key of order.current) {
      const height = heights.current.get(key)
      if (height === undefined) {
        return
      }
      all.push(height)
    }
    const keys = JSON.stringify(order.current)
    setMeasured((previous) =>
      previous.keys === keys && areStructurallyEqual(previous.heights, all)
        ? previous
        : { keys, heights: all }
    )
  }, [])
  useLayoutEffect(() => {
    const keys: string[] = JSON.parse(shownKeys)
    order.current = keys
    for (const key of heights.current.keys()) {
      if (!keys.includes(key)) {
        heights.current.delete(key)
      }
    }
    commit()
  }, [shownKeys, commit])
  // A hidden tab lays out at zero; that is not a height to keep.
  const onRowLayout = useCallback(
    (key: string, height: number) => {
      if (height > 0 && heights.current.get(key) !== height) {
        heights.current.set(key, height)
        commit()
      }
    },
    [commit]
  )
  return { ...measured, onRowLayout }
}

// The placeholder is drawn by Feed per render; it is memoized there, so compare it by identity.
function areActivePropsEqual(previous: ActiveAgentsProps, next: ActiveAgentsProps): boolean {
  const { placeholder: previousPlaceholder, ...previousRest } = previous
  const { placeholder: nextPlaceholder, ...nextRest } = next
  return previousPlaceholder === nextPlaceholder && areStructurallyEqual(previousRest, nextRest)
}

const stylesSheet = themedStyleSheet((colors) => ({
  // A minimum, so large text grows the row instead of clipping.
  empty: {
    minHeight: ACTIVE_ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    gap: spacing.md
  },
  plus: {
    width: HOME_BOT_PICTURE,
    height: HOME_BOT_PICTURE,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.translucentFill
  },
  words: { flex: 1, gap: spacing.xxs },
  emptyText: { ...type.rowTitle, color: colors.textSecondary },
  startText: { ...type.rowSubtitle, fontWeight: '500', color: colors.accentBlue }
}))
