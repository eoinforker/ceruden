import { memo } from 'react'
import { Text, View } from 'react-native'
import { accessRequestPerson } from '../../../src/shared/bots/bot-access-request'
import {
  agentRowSwipeActions,
  clearSwipeAction,
  type AgentListRowHandlers
} from '../agents/MobileAgentListRows'
import { agentStatusGroup } from '../agents/agent-list-rows'
import { agentListRowStylesSheet } from '../agents/MobileAgentListRow'
import { AGENT_ROW_PICTURE } from '../agents/AgentRowPicture'
import { agentListPreview } from '../agents/agent-list-row-text'
import { AgentAgedPressable, AgentRelativeTime } from '../agents/presentation/AgentRelativeTime'
import { MobileBotAvatar } from '../bots/MobileBotAvatar'
import { mobileBotAvatarSource } from '../bots/host-bot-row-facts'
import { hostBotsKey } from '../bots/host-bots-read'
import { itemQuestionLine } from '../bots/items/MobileBotItemRow'
import { PressWash } from '../components/list/PressWash'
import { SwipeRowActions } from '../components/list/SwipeRowActions'
import { homeListStylesSheet } from '../home/home-list-styles'
import type { HostProfile } from '../host-catalog/host-profile'
import { useHostDisplay } from '../host-descriptors/use-host-display'
import type { Translate } from '../i18n/mobile-i18n'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerMediumImpact } from '../platform/haptics/haptics'
import { MobileForkMarkedName } from '../session/fork/MobileForkMarkedName'
import { mobileForkAccessibleName } from '../session/fork/mobile-fork-marked-name'
import { spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../worktree/agent-lineage/agent-row-display'
import { areStructurallyEqual } from '../worktree/catalog/structural-equality'
import { activityEntryNeedsYou, activityEntryUnread, type ActivityEntry } from './activity-entries'
import { MobileProjectTile } from './MobileProjectTile'
import type { ProjectMark } from '../worktree/repositories/use-project-marks'

type BotEntry = Extract<ActivityEntry, { kind: 'item' | 'access' }>
type ItemEntry = Extract<ActivityEntry, { kind: 'item' }>

type RowText = { title: string; state: string | null; preview: string; source: string }

function rowText(entry: ActivityEntry, project: ProjectMark | null, t: Translate): RowText {
  if (entry.kind === 'item') {
    return {
      title: entry.item.title,
      state: t('agents.sections.needsYou', 'Needs you'),
      preview: itemQuestionLine(entry.item, t) ?? '',
      source: entry.bot.title
    }
  }
  if (entry.kind === 'access') {
    const { request, bot } = entry
    return {
      title: t('activity.access.title', '{{person}} wants to ask {{bot}}', {
        person: accessRequestPerson(request),
        bot: bot.title
      }),
      state: t('agents.sections.needsYou', 'Needs you'),
      preview: [request.source === 'slack' ? 'Slack' : 'Linear', request.workspaceName]
        .filter(Boolean)
        .join(' · '),
      source: bot.title
    }
  }
  const { row } = entry
  const group = agentStatusGroup(row.dotState)
  return {
    title: row.title,
    state: activityEntryNeedsYou(entry)
      ? t('agents.sections.needsYou', 'Needs you')
      : group === 'failed'
        ? agentStateLabel(row.dotState, t)
        : null,
    preview: agentListPreview(row.entry.agent, group, row.title),
    source: [row.entry.bot?.name ?? project?.name, row.entry.executionHost?.label]
      .filter(Boolean)
      .join(' · ')
  }
}

/** One thing that waits on the user or finished: what it is, what it says, and the bot or project it's from. */
export const MobileActivityRow = memo(function MobileActivityRow(props: {
  entry: ActivityEntry
  /** An agent row's project; null when a bot is the source. */
  project: ProjectMark | null
  host: HostProfile | null
  nameDesktop: boolean
  handlers: AgentListRowHandlers
  onOpenBot: (entry: BotEntry) => void
  onClearItem: (entry: ItemEntry) => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(activityRowStylesSheet)
  const { entry, project, handlers } = props
  const hostTitle = useHostDisplay(props.host).title
  const desktop = entry.kind === 'agent' ? hostTitle : entry.bot.hostLabel
  const agentRow = entry.kind === 'agent' ? entry.row : null
  const { title, state, preview, source } = rowText(entry, project, t)
  const place = [source, props.nameDesktop ? desktop : null].filter(Boolean).join(' · ')
  const needsYou = activityEntryNeedsYou(entry)
  const unread = activityEntryUnread(entry)
  const swipe = agentRow
    ? agentRowSwipeActions(agentRow, handlers, colors, t)
    : entry.kind === 'item'
      ? { trailing: clearSwipeAction(() => props.onClearItem(entry), colors, t) }
      : {}
  const leading = needsYou ? undefined : swipe.leading
  const longPress = agentRow
    ? () => {
        triggerMediumImpact()
        handlers.onLongPress(agentRow)
      }
    : undefined
  const open = () => (entry.kind === 'agent' ? handlers.onOpen(entry.row) : props.onOpenBot(entry))
  return (
    // An ask stays bold until it is answered, so marking it read would do nothing.
    <SwipeRowActions
      key={entry.kind === 'item' ? entry.item.othersLastEventId : entry.at}
      leading={leading}
      trailing={swipe.trailing}
      trailingCommits
    >
      {(guardPress) => (
        <AgentAgedPressable
          accessibilityRole="button"
          at={entry.at}
          spokenLabel={(age) =>
            [
              agentRow?.forked ? mobileForkAccessibleName(title, t) : title,
              state,
              unread && !needsYou ? t('agents.list.unread', 'Unread') : null,
              preview,
              place,
              age
            ]
              .filter(Boolean)
              .join(', ')
          }
          accessibilityActions={[
            ...(longPress
              ? [
                  {
                    name: 'longpress',
                    label: t('agents.list.actions', 'Actions for {{title}}', { title })
                  }
                ]
              : []),
            ...(leading ? [{ name: 'read', label: leading.accessibilityLabel }] : []),
            ...(swipe.trailing ? [{ name: 'clear', label: swipe.trailing.accessibilityLabel }] : [])
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'longpress') {
              longPress?.()
            } else if (event.nativeEvent.actionName === 'read') {
              leading?.onPress()
            } else if (event.nativeEvent.actionName === 'clear') {
              swipe.trailing?.onPress()
            }
          }}
          style={[homeListStyles.row, styles.row]}
          onPress={guardPress(open)}
          onLongPress={longPress}
          delayLongPress={400}
        >
          {({ pressed }) => (
            <>
              {pressed ? <PressWash /> : null}
              <View style={styles.avatar}>
                <ActivityAvatar entry={entry} project={project} />
              </View>
              <View style={styles.text}>
                <View style={styles.titleLine}>
                  <Text
                    style={[styles.title, unread ? styles.titleUnread : styles.titleRead]}
                    numberOfLines={1}
                  >
                    {agentRow?.forked ? <MobileForkMarkedName name={title} /> : title}
                  </Text>
                  {entry.at > 0 ? <AgentRelativeTime at={entry.at} style={styles.time} /> : null}
                </View>
                {state || preview ? (
                  <Text style={styles.preview} numberOfLines={2}>
                    {state ? (
                      <Text style={needsYou ? styles.stateNeedsYou : styles.stateFailed}>
                        {state}
                      </Text>
                    ) : null}
                    {state && preview ? ' · ' : ''}
                    {preview}
                  </Text>
                ) : null}
                <View style={styles.footer}>
                  <Text style={styles.place} numberOfLines={1}>
                    {place}
                  </Text>
                </View>
              </View>
            </>
          )}
        </AgentAgedPressable>
      )}
    </SwipeRowActions>
  )
}, areStructurallyEqual)

function ActivityAvatar(props: { entry: ActivityEntry; project: ProjectMark | null }) {
  const { entry, project } = props
  if (entry.kind !== 'agent') {
    const { bot } = entry
    return (
      <MobileBotAvatar
        avatar={mobileBotAvatarSource(bot.bot, bot.computerKey)}
        size={AGENT_ROW_PICTURE}
      />
    )
  }
  const { row } = entry
  if (row.entry.bot) {
    return (
      <MobileBotAvatar
        avatar={mobileBotAvatarSource(
          row.entry.bot,
          hostBotsKey(row.hostId, row.entry.executionHost?.id)
        )}
        size={AGENT_ROW_PICTURE}
      />
    )
  }
  return project ? <MobileProjectTile project={project} size={AGENT_ROW_PICTURE} /> : null
}

const activityRowStylesSheet = themedStyleSheet((colors, scheme) => ({
  ...agentListRowStylesSheet.resolve(scheme),
  avatar: { paddingVertical: spacing.md },
  titleRead: { color: colors.textSecondary }
}))
