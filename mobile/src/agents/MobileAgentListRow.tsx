import { Bell, ChevronDown, ChevronRight } from 'lucide-react-native'
import { memo } from 'react'
import { Alert, Pressable, Text, View } from 'react-native'
import { formatAgentTypeLabel } from '../../../src/shared/agent-status/presentation/agent-type-label'
import { mobileBotAvatarSource } from '../bots/host-bot-row-facts'
import { hostBotsKey } from '../bots/host-bots-read'
import { PressWash } from '../components/list/PressWash'
import { SwipeRowActions } from '../components/list/SwipeRowActions'
import { homeListStylesSheet } from '../home/home-list-styles'
import type { ThreadTriageState } from '../home/triage'
import type { HostProfile } from '../host-catalog/host-profile'
import { useHostDisplay } from '../host-descriptors/use-host-display'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerMediumImpact } from '../platform/haptics/haptics'
import { mobileForkAccessibleName } from '../session/fork/mobile-fork-marked-name'
import { MobileForkMarkedName } from '../session/fork/MobileForkMarkedName'
import { pressedStyle, spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../worktree/agent-lineage/agent-row-display'
import { areStructurallyEqual } from '../worktree/catalog/structural-equality'
import type { AgentListSection } from './agent-list-model'
import { agentListPreview } from './agent-list-row-text'
import { agentStatusGroup, rowHasNoProject, type AgentListRow } from './agent-list-rows'
import {
  agentRowSwipeActions,
  clearSwipeAction,
  GLYPH_STATUS,
  TOGGLE_HIT_SLOP,
  WORKER_INDENT,
  workersKey,
  type AgentListRowHandlers
} from './mobile-agent-list-row-actions'
import { buildTriageSwipeAction, MobileAgentTriageControl } from './MobileAgentTriageControl'
import { AgentRowPicture } from './AgentRowPicture'
import { AgentAgedPressable, AgentRelativeTime } from './presentation/AgentRelativeTime'

export {
  agentRowSwipeActions,
  clearSwipeAction,
  WORKER_INDENT,
  workersKey,
  type AgentListRowHandlers
}

// Each refresh rebuilds every row; compare by value so only changed rows redraw. No clock: only the ages tick.
export const MobileAgentListRow = memo(function MobileAgentListRow(props: {
  handlers: AgentListRowHandlers
  row: AgentListRow
  host: HostProfile | null
  footer: AgentListSection['footer']
  nameDesktop: boolean
  /** The Sessions list: only a thread that needs you or failed says more than its title and project. */
  quiet?: boolean
  /** The header above names the project, so the row names its workspace. */
  projectNamed?: boolean
  /** Undefined when the row has no workers to show. */
  workersOpen?: boolean
  onToggleWorkers: (key: string) => void
  staleStateEmpty?: boolean
  /** Matches the enclosing FlatList keyExtractor so off-screen working rings pause. */
  visibilityKey?: string
  triageMode?: ThreadTriageState
  onTriageAction?: (row: AgentListRow, mode: ThreadTriageState) => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(agentListRowStylesSheet)
  const { row, triageMode, onTriageAction } = props
  const { agent } = row.entry
  const desktop = useHostDisplay(props.host).title
  const { title } = row
  const group = row.stale ? null : agentStatusGroup(row.dotState)
  const needsYou = group === 'needs-you'
  const preview =
    props.quiet && !needsYou && group !== 'failed' ? '' : agentListPreview(agent, group, title)
  // The Agents section's word for a permission prompt, not the workspace rows' "Needs attention".
  const stateWord =
    !needsYou && group !== 'failed'
      ? ''
      : row.dotState === 'permission'
        ? t('agents.sections.needsYou', 'Needs you')
        : agentStateLabel(row.dotState, t)
  const spokenState = row.dotState === 'monitoring' ? agentStateLabel(row.dotState, t) : stateWord
  const where =
    props.footer === 'agent'
      ? formatAgentTypeLabel(agent.agentType)
      : rowHasNoProject(row)
        ? null
        : props.quiet && !props.projectNamed && !row.entry.bot
          ? row.entry.repo
          : row.entry.workspaceName
  const place = [
    // A bot's chat is often named after its bot; the same words twice say nothing.
    where === title ? null : where,
    row.entry.executionHost?.label,
    props.nameDesktop ? desktop : null
  ]
    .filter(Boolean)
    .join(' · ')
  const workerCount = row.workers.length
  const workersLabel =
    workerCount === 1
      ? t('agents.list.workers_one', '{{count}} worker', { count: workerCount })
      : t('agents.list.workers_other', '{{count}} workers', { count: workerCount })
  // The row is one accessibility element, so screen readers reach the workers toggle through it.
  const workersAction =
    props.workersOpen === undefined
      ? null
      : {
          name: 'toggleWorkers',
          label: props.workersOpen
            ? t('agents.list.hideWorkers', 'Hide {{workers}}', { workers: workersLabel })
            : t('agents.list.showWorkers', 'Show {{workers}}', { workers: workersLabel })
        }
  const longPress = () => {
    triggerMediumImpact()
    props.handlers.onLongPress(row)
  }
  const open = () => {
    if (row.offline) {
      Alert.alert(
        t('agents.list.offlineTitle', '{{desktop}} is offline', { desktop }),
        t('agents.list.offlineMessage', 'Reconnect it to open this agent.')
      )
      return
    }
    props.handlers.onOpen(row)
  }
  const actionsLabel = t('agents.list.actions', 'Actions for {{title}}', { title })
  const unread = row.unread === true
  const triagePress =
    triageMode && onTriageAction ? () => onTriageAction(row, triageMode) : undefined
  const hasFooter =
    place !== '' || unread || triagePress !== undefined || props.workersOpen !== undefined
  const baseSwipe = agentRowSwipeActions(row, props.handlers, colors, t)
  const triageSwipe = triagePress
    ? buildTriageSwipeAction(triageMode, triagePress, colors, t)
    : undefined
  const trailingSwipe =
    baseSwipe.trailing && triageSwipe
      ? [baseSwipe.trailing, triageSwipe]
      : (baseSwipe.trailing ?? triageSwipe)
  return (
    <SwipeRowActions leading={baseSwipe.leading} trailing={trailingSwipe}>
      {(guardPress) => (
        <AgentAgedPressable
          accessibilityRole="button"
          at={row.timeAt}
          spokenLabel={(age) =>
            [
              row.forked ? mobileForkAccessibleName(title, t) : title,
              unread ? t('agents.list.unread', 'Unread') : null,
              spokenState || null,
              preview || null,
              place,
              age,
              workersAction ? workersLabel : null
            ]
              .filter(Boolean)
              .join(', ')
          }
          accessibilityState={
            props.workersOpen === undefined ? undefined : { expanded: props.workersOpen }
          }
          accessibilityActions={[
            { name: 'longpress', label: actionsLabel },
            ...(workersAction ? [workersAction] : []),
            ...(triageSwipe ? [{ name: 'triage', label: triageSwipe.accessibilityLabel }] : [])
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'longpress') {
              longPress()
            } else if (event.nativeEvent.actionName === 'toggleWorkers') {
              props.onToggleWorkers(workersKey(row))
            } else if (event.nativeEvent.actionName === 'triage') {
              triagePress?.()
            }
          }}
          style={[
            homeListStyles.row,
            styles.row,
            row.depth > 0 && { paddingLeft: spacing.lg + row.depth * WORKER_INDENT }
          ]}
          onPress={guardPress(open)}
          onLongPress={longPress}
          delayLongPress={400}
        >
          {({ pressed }) => (
            <>
              {pressed ? <PressWash /> : null}
              <View
                style={row.stale && homeListStyles.rowDisabled}
                accessible={false}
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <AgentRowPicture
                  bot={
                    row.entry.bot
                      ? mobileBotAvatarSource(
                          row.entry.bot,
                          hostBotsKey(row.hostId, row.entry.executionHost?.id)
                        )
                      : null
                  }
                  agentType={agent.agentType}
                  status={row.stale && props.staleStateEmpty ? null : GLYPH_STATUS[row.dotState]}
                  worker={row.depth > 0}
                  visibilityKey={props.visibilityKey}
                />
              </View>
              <View style={[styles.text, row.stale && homeListStyles.rowDisabled]}>
                <View style={styles.titleLine}>
                  <Text style={[styles.title, unread && styles.titleUnread]} numberOfLines={1}>
                    {row.forked ? <MobileForkMarkedName name={title} /> : title}
                  </Text>
                  {row.timeAt > 0 ? (
                    <AgentRelativeTime at={row.timeAt} style={styles.time} />
                  ) : null}
                </View>
                {stateWord || preview ? (
                  <Text style={styles.preview} numberOfLines={row.depth > 0 ? 1 : 2}>
                    {stateWord ? (
                      <Text
                        style={
                          row.dotState === 'failed'
                            ? styles.stateFailed
                            : needsYou
                              ? styles.stateNeedsYou
                              : undefined
                        }
                      >
                        {stateWord}
                      </Text>
                    ) : null}
                    {stateWord && preview ? ' · ' : ''}
                    {preview}
                  </Text>
                ) : null}
                {hasFooter ? (
                  <View style={styles.footer}>
                    <Text style={styles.place} numberOfLines={1}>
                      {place}
                    </Text>
                    <View style={styles.trailing}>
                      {triagePress && triageMode ? (
                        <MobileAgentTriageControl
                          mode={triageMode}
                          title={title}
                          onPress={guardPress(triagePress)}
                        />
                      ) : null}
                      {unread ? (
                        <Bell size={12} color={colors.statusAmber} fill={colors.statusAmber} />
                      ) : null}
                      {props.workersOpen !== undefined ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityState={{ expanded: props.workersOpen }}
                          hitSlop={TOGGLE_HIT_SLOP}
                          style={({ pressed }) => [styles.workers, pressed && pressedStyle]}
                          onPress={(event) => {
                            event.stopPropagation()
                            guardPress(() => props.onToggleWorkers(workersKey(row)))()
                          }}
                        >
                          <Text style={styles.workersLabel} numberOfLines={1}>
                            {workersLabel}
                          </Text>
                          {props.workersOpen ? (
                            <ChevronDown size={13} color={colors.textSecondary} />
                          ) : (
                            <ChevronRight size={13} color={colors.textSecondary} />
                          )}
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ) : null}
              </View>
            </>
          )}
        </AgentAgedPressable>
      )}
    </SwipeRowActions>
  )
}, areStructurallyEqual)

/** Shared with Activity, which lists the same sessions. */
export const agentListRowStylesSheet = themedStyleSheet((colors) => ({
  text: { flex: 1, minWidth: 0, paddingTop: 12, paddingBottom: 13, paddingRight: 16, gap: 4 },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // Opaque so swipe actions stay hidden behind the row; the press wash layers over it.
  row: { backgroundColor: colors.sheetGroup },
  title: { ...type.rowTitle, flex: 1, minWidth: 0, fontWeight: '500', color: colors.textPrimary },
  titleUnread: { fontWeight: '600' },
  time: { ...type.meta, flexShrink: 0, color: colors.textMuted },
  preview: { ...type.rowSubtitle, color: colors.textSecondary },
  stateNeedsYou: { color: colors.agentQuestionText, fontWeight: '600' },
  stateFailed: { color: colors.statusRed, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, marginTop: 1 },
  place: { ...type.meta, flexShrink: 1, minWidth: 0, color: colors.textMuted },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    marginLeft: 'auto'
  },
  workers: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  workersLabel: { ...type.meta, fontWeight: '500', color: colors.textSecondary }
}))
