import { memo, useMemo, type ReactNode } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { HomeNeedsYouCards, type AskingBotRow } from './bots/HomeNeedsYouCards'
import type { HomeBotRow } from './bots/home-bot-rows'
import { MobileHomeBotRows } from './bots/MobileHomeBotRow'
import { homeListStylesSheet } from './home-list-styles'
import { MobileHomeSectionHeading } from './MobileHomeSectionHeading'
import { useResponsiveLayout } from '../layout/responsive-layout'
import { spacing } from '../theme/mobile-theme'
import { useThemedStyles } from '../theme/themed-styles'

// The Bots tab has the rest.
export const BOT_ROWS_SHOWN = 4

/** Feed's first section: the bots that need you, then the most recent; hidden when none can be listed. */
export const MobileHomeBots = memo(function MobileHomeBots(props: {
  rows: readonly HomeBotRow[]
  onOpen: (row: HomeBotRow, paneKey?: string) => void
  onSeeAll: () => void
  /** A computer's first listing is still out: the heading shows only the last known total, never a partial one. */
  pending?: boolean
  lastTotal?: number
  /** Stands in for the rows not in yet; a card of its own when no row is. */
  placeholder?: ReactNode
}) {
  const t = useMobileTranslation()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const { width } = useWindowDimensions()
  const { isWideLayout, contentMaxWidth } = useResponsiveLayout()
  const asking = useMemo(
    () =>
      props.rows.filter(
        (row): row is AskingBotRow => row.kind === 'bot' && !row.offline && row.needsYou > 0
      ),
    [props.rows]
  )
  const quiet = useMemo(
    () => props.rows.filter((row) => !asking.some((other) => other.key === row.key)),
    [props.rows, asking]
  )
  const shown = useMemo(() => quiet.slice(0, BOT_ROWS_SHOWN), [quiet])
  // Only rows that would read the same name their computer; the Bots tab groups by computer.
  const named = useMemo(
    () =>
      new Set(
        shown
          .filter((row) =>
            shown.some((other) => other.title === row.title && other.placeKey !== row.placeKey)
          )
          .map((row) => row.key)
      ),
    [shown]
  )
  const total = props.rows.length
  if (total === 0 && !props.placeholder) {
    return null
  }
  const count = !props.pending
    ? total
    : props.lastTotal !== undefined && props.lastTotal >= total
      ? props.lastTotal
      : undefined
  const more = !props.pending && quiet.length > BOT_ROWS_SHOWN
  return (
    <>
      {asking.length > 0 ? (
        <>
          <MobileHomeSectionHeading
            title={t('home.needsYou.heading', 'Needs you')}
            count={asking.length}
            first
          />
          <HomeNeedsYouCards
            rows={asking}
            width={(isWideLayout ? Math.min(width, contentMaxWidth) : width) - spacing.lg * 2}
            onOpen={props.onOpen}
          />
        </>
      ) : null}
      {quiet.length === 0 && !props.placeholder ? null : (
        <>
          <MobileHomeSectionHeading
            title={t('bots.section.title', 'Bots')}
            count={count}
            aside={more ? t('home.bots.seeAll', 'See all bots') : undefined}
            onAsidePress={more ? props.onSeeAll : undefined}
            first={asking.length === 0}
          />
          {quiet.length === 0 ? (
            props.placeholder
          ) : (
            <View style={homeListStyles.group}>
              <MobileHomeBotRows rows={shown} grouped nameComputer={named} onOpen={props.onOpen} />
              {props.placeholder}
            </View>
          )}
        </>
      )}
    </>
  )
})
