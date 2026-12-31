import { useRef, useState } from 'react'
import { FolderPlus, MessageCircle, Plus } from 'lucide-react-native'
import { Text, View } from 'react-native'
import { MobileProjectTile } from '../activity/MobileProjectTile'
import { BottomDrawer, PushLevels } from '../components/bottom-drawer/BottomDrawer'
import { useBottomDrawerFollowUp } from '../components/bottom-drawer/use-bottom-drawer-follow-up'
import { LoadingSpinner } from '../components/feedback/LoadingSpinner'
import {
  LIST_FACE_INSET,
  LIST_FACE_SLOT,
  LIST_LEADING_INSET,
  ListGroup,
  ListRow,
  SectionHeader
} from '../components/list/ListGroup'
import { SheetHeader } from '../components/nav-bar/SheetHeader'
import { MobileHomeBotRows, spansComputers } from '../home/bots/MobileHomeBotRow'
import type { HomeSideChatBotRow } from '../home/bots/use-start-home-bot-side-chat'
import { homeListStylesSheet } from '../home/home-list-styles'
import { HomeBotIcon } from '../home/tabs/home-tab-icons'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerError } from '../platform/haptics/haptics'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { useProjectMarks } from '../worktree/repositories/use-project-marks'
import {
  AddProjectView,
  addProjectViewBusy,
  addProjectViewFills
} from '../project-admission/AddProjectView'
import { isStarterPlace, type NewThreadPlace } from './new-thread-places'
import { createStarterPlace } from './starter-place'
import { useNewThreadAddProject } from './use-new-thread-add-project'
import { startNewThread } from './start-new-thread'

const QUICK_PROJECTS = 4
const NO_PROJECT = 'no-project'
const QUICK_BOTS = 3
const NO_BOTS: readonly HomeSideChatBotRow[] = []

type Page = 'start' | 'projects' | 'bots'

/** Every +: start a thread in a project with one tap, or make a workspace or a bot. */
export function NewThreadSheet(props: {
  visible: boolean
  onClose: () => void
  /** Latest used first. */
  places: readonly NewThreadPlace[]
  clients: readonly { hostId: string; client: RpcClient }[]
  /** Names a project's computer where the list spans several. */
  computerName?: (hostId: string) => string | undefined
  onOpenThread: (place: NewThreadPlace, paneKey: string | null) => void
  onNewWorkspace?: () => void
  onNewBot?: () => void
  /** Bots a side chat can start with: needs you first, then latest activity. */
  bots?: readonly HomeSideChatBotRow[]
  onStartSideChat?: (row: HomeSideChatBotRow) => void
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const { bots = NO_BOTS, clients, visible } = props
  const starter = props.places.find(isStarterPlace)
  const places = props.places.filter((place) => !isStarterPlace(place))
  const [page, setPage] = useState<Page>('start')
  const [starting, setStarting] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<symbol | null>(null)
  // Every close resets the sheet, including Home closing it when its last computer goes.
  if (!visible && (page !== 'start' || starting || error)) {
    setPage('start')
    setStarting(null)
    setError(null)
  }
  const followUp = useBottomDrawerFollowUp(() => {
    // A thread still starting stays in its project's list; it no longer takes over the screen.
    request.current = null
    addProject.close()
    props.onClose()
  })
  // Runs once this sheet's Modal is gone: iOS won't present another over one still closing.
  const pick = (action: () => void) => () => followUp.closeThen(action)
  const markOf = useProjectMarks(places, clients, visible)
  const clientOf = (hostId: string) =>
    clients.find((entry) => entry.hostId === hostId)?.client ?? null
  const start = async (key: string, findPlace: () => Promise<NewThreadPlace | null>) => {
    if (request.current) {
      return
    }
    const mine = Symbol(key)
    request.current = mine
    setError(null)
    setStarting(key)
    const place = await findPlace().catch(() => null)
    const result = await startNewThread(place && clientOf(place.hostId), place)
    if (request.current !== mine) {
      return
    }
    request.current = null
    setStarting(null)
    if (result.kind === 'started' && place) {
      followUp.closeThen(() => props.onOpenThread(place, result.paneKey))
      return
    }
    triggerError()
    setError(
      result.kind === 'failed'
        ? result.message
        : t('newThread.failed', 'Couldn’t start a thread. Try again.')
    )
  }
  const startIn = (place: NewThreadPlace) => start(place.key, () => Promise.resolve(place))
  // Where a removed starter workspace is made again: the computer used last.
  const homeHost = starter?.hostId ?? places[0]?.hostId ?? clients[0]?.hostId
  const startWithNoProject = () =>
    start(NO_PROJECT, async () => {
      const client = homeHost ? clientOf(homeHost) : null
      return starter ?? (client && homeHost ? createStarterPlace(client, homeHost) : null)
    })
  const { flow: addProject, canAdd } = useNewThreadAddProject({
    clients,
    visible,
    computerName: props.computerName,
    onAdded: (place) => void startIn(place)
  })
  const adding = addProject.page !== null
  const fills = addProjectViewFills(addProject.page)
  const manyComputers = new Set(props.places.map((place) => place.hostId)).size > 1
  const projectRows = (shown: readonly NewThreadPlace[]) => (
    <ListGroup separatorInset={LIST_FACE_INSET}>
      {shown.map((place) => {
        const computer = manyComputers ? props.computerName?.(place.hostId) : undefined
        const where = place.branch || (place.workspace === place.project ? '' : place.workspace)
        return (
          <ListRow
            key={place.key}
            emphasis="content"
            title={place.project}
            subtitle={[where, computer].filter(Boolean).join(' · ') || undefined}
            subtitleLines={1}
            leading={
              <MobileProjectTile
                project={markOf({ ...place, name: place.project })}
                size={LIST_FACE_SLOT}
              />
            }
            accessory={
              starting === place.key ? (
                <LoadingSpinner size={16} color={colors.textSecondary} />
              ) : undefined
            }
            busy={starting !== null}
            accessibilityLabel={t('newThread.in', 'New thread in {{project}}', {
              project: place.project
            })}
            onPress={() => void startIn(place)}
          />
        )
      })}
    </ListGroup>
  )
  const noProjectRow = (
    <ListGroup separatorInset={LIST_FACE_INSET}>
      <ListRow
        emphasis="content"
        title={t('newThread.noProject', 'No project')}
        subtitle={(manyComputers && homeHost && props.computerName?.(homeHost)) || undefined}
        subtitleLines={1}
        leading={
          <View style={styles.noProjectFace}>
            <MessageCircle size={18} color={colors.textSecondary} />
          </View>
        }
        accessory={
          starting === NO_PROJECT ? (
            <LoadingSpinner size={16} color={colors.textSecondary} />
          ) : undefined
        }
        busy={starting !== null}
        accessibilityLabel={t('newThread.withNoProject', 'New thread with no project')}
        onPress={() => void startWithNoProject()}
      />
    </ListGroup>
  )
  const startByKey = (picked: { key: string }) => {
    const row = bots.find((bot) => bot.key === picked.key)
    if (row) {
      pick(() => props.onStartSideChat?.(row))()
    }
  }
  const botRows = (shown: readonly HomeSideChatBotRow[]) => (
    <View style={homeListStyles.group}>
      <MobileHomeBotRows
        rows={shown}
        grouped
        nameComputer={spansComputers(shown) ? new Set(shown.map((row) => row.key)) : undefined}
        onOpen={startByKey}
      />
    </View>
  )
  const problem = error ? (
    <Text style={styles.error} accessibilityLiveRegion="polite">
      {error}
    </Text>
  ) : null
  const title = t('newThread.title', 'New thread')
  const sideChatWith = t('home.start.sideChatWith', 'Side chat with')
  const starts = [
    canAdd && {
      key: 'project',
      title: t('newThread.addProject', 'Add a project'),
      icon: FolderPlus,
      onPress: () => addProject.open('choose'),
      stays: true
    },
    props.onNewWorkspace && {
      key: 'workspace',
      title: t('home.search.newWorkspace', 'New workspace'),
      icon: Plus,
      onPress: props.onNewWorkspace
    },
    props.onNewBot && {
      key: 'bot',
      title: t('home.search.newBot', 'New bot'),
      icon: HomeBotIcon,
      onPress: props.onNewBot
    }
  ].filter((entry) => typeof entry === 'object')
  return (
    <BottomDrawer
      visible={visible}
      {...followUp.drawerProps}
      dismissible={!addProjectViewBusy(addProject)}
      fillAvailable={fills}
      contentScrollable={!fills}
      dragContentToDismiss={!fills}
    >
      {adding ? (
        <AddProjectView flow={addProject} />
      ) : (
        <PushLevels level={page} depth={page === 'start' ? 0 : 1}>
          {page === 'start' ? (
            <>
              <View style={styles.header}>
                <SheetHeader title={title} />
              </View>
              {homeHost ? noProjectRow : null}
              {places.length > 0 ? (
                <>
                  <SectionHeader title={t('newThread.inProject', 'In a project')} />
                  {projectRows(places.slice(0, QUICK_PROJECTS))}
                </>
              ) : null}
              {problem}
              {places.length > QUICK_PROJECTS ? (
                <View style={homeListStyles.headinglessGroup}>
                  <ListGroup>
                    <ListRow
                      title={t('newThread.allProjects', 'All projects')}
                      value={String(places.length)}
                      navigates
                      onPress={() => setPage('projects')}
                    />
                  </ListGroup>
                </View>
              ) : null}
              {starts.length > 0 ? (
                <View style={homeListStyles.headinglessGroup}>
                  <ListGroup separatorInset={LIST_LEADING_INSET}>
                    {starts.map((entry) => (
                      <ListRow
                        key={entry.key}
                        title={entry.title}
                        leading={<entry.icon size={18} color={colors.textSecondary} />}
                        onPress={'stays' in entry ? entry.onPress : pick(entry.onPress)}
                      />
                    ))}
                  </ListGroup>
                </View>
              ) : null}
              {bots.length > 0 ? (
                <>
                  <SectionHeader title={sideChatWith} />
                  {botRows(bots.slice(0, QUICK_BOTS))}
                </>
              ) : null}
              {bots.length > QUICK_BOTS ? (
                <View style={homeListStyles.headinglessGroup}>
                  <ListGroup>
                    <ListRow
                      title={t('home.start.allBots', 'All bots')}
                      value={String(bots.length)}
                      navigates
                      onPress={() => setPage('bots')}
                    />
                  </ListGroup>
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View style={styles.header}>
                <SheetHeader
                  title={page === 'bots' ? sideChatWith : title}
                  leading={{ label: t('common.back', 'Back'), onPress: () => setPage('start') }}
                />
              </View>
              {page === 'bots' ? botRows(bots) : projectRows(places)}
              {page === 'projects' ? problem : null}
            </>
          )}
        </PushLevels>
      )}
    </BottomDrawer>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  header: { marginBottom: spacing.xs },
  noProjectFace: {
    width: LIST_FACE_SLOT,
    height: LIST_FACE_SLOT,
    alignItems: 'center',
    justifyContent: 'center'
  },
  error: {
    ...type.rowSubtitle,
    color: colors.statusRed,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg
  }
}))
