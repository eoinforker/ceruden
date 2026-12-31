import { useFocusEffect } from 'expo-router'
import { useCallback, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert, BackHandler, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { useOpenMobileAccounts } from '../accounts/use-open-mobile-accounts'
import { ConfirmModal } from '../components/sheets/ConfirmModal'
import { getHostListActionSheetActions } from '../host-list-action-sheet-actions'
import { triggerError, triggerMediumImpact } from '../platform/haptics/haptics'
import { useMobileDictationClearance } from '../dictation/mobile-dictation-host-context'
import { useAgentListRowActions } from '../agents/use-agent-list-row-actions'
import { useOpenMobileTasks } from '../tasks/use-open-mobile-tasks'
import { useOpenMobileAutomations } from '../automations/use-open-mobile-automations'
import { spacing } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import {
  useDisconnectHostClient,
  useForceReconnect,
  useForgetHostClient,
  useRefreshHostClient
} from '../transport/connection/host-client-hooks'
import { resolveHomeHostConnectionState } from '../transport/hosts/home-host-auto-connect'
import { removeHostAndCloseClient } from '../host-catalog/host-removal-lifecycle'
import { loadHostCatalog } from '../host-catalog/host-store'
import type { HostCatalogEntry, HostProfile } from '../host-catalog/host-profile'
import { useOpenMobileHostEdit } from '../host-screen/identity/use-open-mobile-host-edit'
import { handOffPastedPairingCode } from '../pairing/pasted-pairing-code'
import { useMobileHomeData } from './use-mobile-home-data'
import { useHomeSparePage } from './use-home-spare-page'
import { useHomeNewThread } from './use-home-new-thread'
import { ComputerSheet, type ComputerDestination } from './computers/ComputerSheet'
import { classifyHomeHostConnection } from './home-host-connection-projection'
import { MobileHomeWelcome } from './MobileHomeWelcome'
import { HOME_TABS, type HomeTabId } from './tabs/home-tabs'
import { MobileHomeActivityTab } from './tabs/MobileHomeActivityTab'
import { MobileHomeAgentsTab } from './tabs/MobileHomeAgentsTab'
import { useHomeSessionsSegment } from './tabs/use-home-sessions-segment'
import { MobileHomeAutomationsTab } from './tabs/MobileHomeAutomationsTab'
import { MobileHomeBotsTab } from './tabs/MobileHomeBotsTab'
import { HomeNewBotSheet, useHomeNewBotSheet } from './bots/HomeNewBotSheet'
import { homeNewBotComputers, type HomeBotRow } from './bots/home-bot-rows'
import { botGroupRouteHref } from '../bots/bot-group-room-host'
import { useOpenBotHome } from '../bots/use-open-bot-home'
import { MobileHomeFab } from './tabs/MobileHomeFab'
import { MobileHomeFeedTab } from './tabs/MobileHomeFeedTab'
import { MobileHomeNavigation } from './tabs/MobileHomeNavigation'
import { HomeTabBarUnderKeyboard, HomeTabPane } from './tabs/MobileHomeTabBar'
import { MobileHomeUsageTab } from './tabs/MobileHomeUsageTab'

// Floating button height (56), gap above the tab bar, hitSlop (6), and breathing room for trailing controls.
const FAB_CLEARANCE = 56 + spacing.lg + 6 + spacing.md

export function MobileHomeScreen() {
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const data = useMobileHomeData()
  useHomeSparePage(data.hostCatalogLoaded ? data.sortedHosts.map((host) => host.id) : [])
  const insets = useSafeAreaInsets()
  const openMobileHostEdit = useOpenMobileHostEdit()
  const openMobileTasks = useOpenMobileTasks()
  const openMobileAutomations = useOpenMobileAutomations()
  const openMobileAccounts = useOpenMobileAccounts()
  const disconnectHostClient = useDisconnectHostClient()
  const forgetHostClient = useForgetHostClient()
  const refreshHostClient = useRefreshHostClient()
  const queryClient = useQueryClient()
  const forceReconnectHost = useForceReconnect()
  const [actionTarget, setActionTarget] = useState<HostProfile | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<{ id: string; name: string } | null>(null)
  const [tab, setTab] = useState<HomeTabId>('feed')
  // A tab mounts on first visit and then stays mounted, keeping its scroll and data.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<HomeTabId>>(() => new Set(['feed']))
  const [automationsHostId, setAutomationsHostId] = useState<string | null>(null)
  const openBotHome = useOpenBotHome({ standalone: true })
  const [tabBarHeight, setTabBarHeight] = useState(0)
  const [agentsBarHeight, setAgentsBarHeight] = useState(0)
  const [botsBarHeight, setBotsBarHeight] = useState(0)
  const [feedBarHeight, setFeedBarHeight] = useState(0)
  const [focused, setFocused] = useState(true)
  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, [])
  )
  // What Home's bottom chrome covers: the tab bar, plus the Feed, Agents or Bots bar above it.
  const barHeights: Partial<Record<HomeTabId, number>> = {
    feed: feedBarHeight,
    agents: agentsBarHeight,
    bots: botsBarHeight
  }
  const bottomCovered = tabBarHeight + (barHeights[tab] ?? 0)
  // The pill floats over whatever screen is on top, so only a focused Home asks it to clear Home's bars.
  useMobileDictationClearance(focused ? bottomCovered : 0)
  const agentActions = useAgentListRowActions(
    bottomCovered,
    data.sortedHosts,
    data.applyAgentActivity
  )

  const selectTab = useCallback((next: HomeTabId) => {
    setTab(next)
    setVisitedTabs((visited) => (visited.has(next) ? visited : new Set([...visited, next])))
  }, [])

  // Android Back from another tab returns to Feed before it leaves the app.
  useFocusEffect(
    useCallback(() => {
      if (tab === 'feed') {
        return undefined
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        selectTab('feed')
        return true
      })
      return () => subscription.remove()
    }, [selectTab, tab])
  )

  // Stable handlers keep the memoized Feed sections and desktop rows from redrawing on every Home update.
  const { router, setHostCatalog } = data
  const sessionsTab = useHomeSessionsSegment(useCallback(() => selectTab('agents'), [selectTab]))
  const seeAllBots = useCallback(() => selectTab('bots'), [selectTab])
  const openHost = useCallback(
    (host: HostCatalogEntry) => {
      if (host.credentialStatus === 'missing') {
        router.push('/pair-scan')
      } else if (host.credentialStatus === 'temporarily-unavailable') {
        void loadHostCatalog()
          .then(setHostCatalog)
          .catch(() =>
            Alert.alert(
              t('home.screen.pairingCheckFailed', 'Couldn’t check pairing'),
              t('home.screen.tryAgain', 'Please try again.')
            )
          )
      } else {
        router.push(`/h/${host.id}`)
      }
    },
    [router, setHostCatalog, t]
  )

  const openHostActions = useCallback((host: HostCatalogEntry) => {
    triggerMediumImpact()
    if (host.profile) {
      setActionTarget(host.profile)
    } else {
      setConfirmRemove(host)
    }
  }, [])

  const openTasks = useCallback((hostId: string) => openMobileTasks(hostId), [openMobileTasks])
  const createAutomation = useCallback(
    (hostId: string) => openMobileAutomations(hostId, { create: true }),
    [openMobileAutomations]
  )
  const openAutomations = useCallback(
    (hostId: string) => openMobileAutomations(hostId),
    [openMobileAutomations]
  )

  async function handleRemove(): Promise<void> {
    if (!confirmRemove) {
      return
    }
    const host = confirmRemove
    try {
      await removeHostAndCloseClient(host.id, forgetHostClient, queryClient)
      setConfirmRemove(null)
      data.setHostCatalog(await loadHostCatalog())
    } catch {
      setConfirmRemove(host)
      triggerError()
      Alert.alert(
        t('home.screen.removeComputerFailed', 'Couldn’t remove computer'),
        t('home.screen.tryAgain', 'Please try again.')
      )
    }
  }

  const pairDesktop = useCallback(() => router.push('/pair-scan'), [router])
  const pastePairingCode = useCallback(
    (code: string) => {
      handOffPastedPairingCode(code)
      router.push('/pair-scan')
    },
    [router]
  )
  const openSettings = useCallback(() => router.push('/settings'), [router])
  const openBot = useCallback(
    (row: HomeBotRow, paneKey?: string) =>
      // A shared agent opens while its owner's computer is away: its page says so.
      row.kind === 'shared'
        ? router.push(
            `/h/${encodeURIComponent(row.pairedHostId)}/shared/${encodeURIComponent(row.environmentId)}`
          )
        : row.offline
          ? Alert.alert(
              t('bots.list.cantReach', 'Can’t reach {{host}}. Its bots show when it’s back.', {
                host: row.hostLabel
              })
            )
          : row.kind === 'bot'
            ? openBotHome(row, row.bot, paneKey ? { paneKey } : undefined)
            : router.push(botGroupRouteHref(row.pairedHostId, row.group.id, row.executionHost)),
    [openBotHome, router, t]
  )
  const { bots, allClients } = data
  // + shows only when a connected computer takes a new bot; the tab's lines say why not.
  const canCreateBot = useMemo(
    () => homeNewBotComputers(bots, t).some((computer) => computer.refusal === undefined),
    [bots, t]
  )
  const newBot = useHomeNewBotSheet(canCreateBot)
  const clientOf = useCallback(
    (pairedHostId: string) =>
      allClients.find((entry) => entry.hostId === pairedHostId)?.client ?? null,
    [allClients]
  )
  const openDestination = (hostId: string, destination: ComputerDestination) => {
    if (destination === 'tasks') {
      openMobileTasks(hostId)
    } else if (destination === 'automations') {
      openMobileAutomations(hostId)
    } else if (destination === 'usage') {
      openMobileAccounts(hostId)
    } else {
      router.push(`/h/${hostId}`)
    }
  }

  const newThread = useHomeNewThread(data, focused, newBot.openBlank)
  const automationsHasFab =
    automationsHostId != null && data.hostStates[automationsHostId] === 'connected'
  const automationsBottomInset = spacing.xl + (automationsHasFab ? FAB_CLEARANCE : 0)

  if (data.hostCatalogLoaded && data.hostCatalog.length === 0) {
    return <MobileHomeWelcome onScanCode={pairDesktop} onPasteCode={pastePairingCode} />
  }

  return (
    // Agent rows swipe; no gesture root sits above Home.
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.fill}>
          {HOME_TABS.map((id) =>
            visitedTabs.has(id) ? (
              <HomeTabPane key={id} visible={id === tab} spinnerActive={focused && id === tab}>
                {id === 'feed' ? (
                  <MobileHomeFeedTab
                    data={data}
                    bottomInset={spacing.xl}
                    agentHandlers={agentActions.handlers}
                    onSeeAllAgents={sessionsTab.seeAllAgents}
                    onOpenBot={openBot}
                    onSeeAllBots={seeAllBots}
                    onOpenHost={openHost}
                    onOpenHostActions={openHostActions}
                    onPairDesktop={pairDesktop}
                    onOpenTasks={openTasks}
                    onOpenSettings={openSettings}
                    onNewThread={newThread.onNewThread}
                    onNewWorkspace={newThread.onNewWorkspace}
                    onNewBot={newBot.openBlank}
                    onStarterBot={newBot.openStarter}
                    barHeight={feedBarHeight}
                    onBarHeightChange={setFeedBarHeight}
                    active={focused && id === tab}
                  />
                ) : id === 'bots' ? (
                  <MobileHomeBotsTab
                    data={data}
                    bottomInset={spacing.xl}
                    active={id === tab}
                    onBarHeightChange={setBotsBarHeight}
                    onNewBot={newBot.openBlank}
                    onOpenBot={openBot}
                  />
                ) : id === 'agents' ? (
                  <MobileHomeAgentsTab
                    data={data}
                    handlers={agentActions.handlers}
                    active={id === tab}
                    onBarHeightChange={setAgentsBarHeight}
                    onNewThread={newThread.onNewThread}
                    segment={sessionsTab.segment}
                    onSegmentChange={sessionsTab.setSegment}
                  />
                ) : id === 'usage' ? (
                  <MobileHomeUsageTab
                    active={id === tab}
                    hosts={data.sortedHosts}
                    connectedHosts={data.connectedHosts}
                    hostCatalog={data.hostCatalog}
                    hostCatalogLoaded={data.hostCatalogLoaded}
                    hostCatalogAuthoritative={data.hostCatalogAuthoritative}
                    hostStates={data.hostStates}
                    accountsByHost={data.accountsByHost}
                    stats={data.stats}
                    bottomInset={spacing.xl}
                    onOpenAccounts={openMobileAccounts}
                  />
                ) : id === 'activity' ? (
                  <MobileHomeActivityTab
                    data={data}
                    agentHandlers={agentActions.handlers}
                    active={focused && id === tab}
                  />
                ) : (
                  <MobileHomeAutomationsTab
                    active={id === tab}
                    hosts={data.sortedHosts}
                    connectedHosts={data.connectedHosts}
                    hostCatalog={data.hostCatalog}
                    hostCatalogLoaded={data.hostCatalogLoaded}
                    hostCatalogAuthoritative={data.hostCatalogAuthoritative}
                    hostStates={data.hostStates}
                    bottomInset={automationsBottomInset}
                    onOpenAutomations={openAutomations}
                    onHostChange={setAutomationsHostId}
                    onCreate={createAutomation}
                  />
                )}
              </HomeTabPane>
            ) : null
          )}
          <MobileHomeFab
            visible={tab === 'automations' && automationsHasFab}
            accessibilityLabel={t('home.automationsTab.newAutomation', 'New automation')}
            bottom={spacing.lg}
            onPress={() =>
              automationsHasFab && openMobileAutomations(automationsHostId, { create: true })
            }
          />
        </View>
        <View onLayout={(event) => setTabBarHeight(event.nativeEvent.layout.height)}>
          <HomeTabBarUnderKeyboard focused={focused}>
            <MobileHomeNavigation
              focused={focused}
              active={tab}
              bottomInset={insets.bottom}
              agentsBadge={data.agentsNeedingYou.length}
              botsBadge={data.bots.needsYou}
              activityBadge={data.activityNeedsYou}
              connectedHosts={data.connectedHosts}
              onSelect={selectTab}
            />
          </HomeTabBarUnderKeyboard>
        </View>
        {agentActions.sheet}
        {newThread.sheet}
        <HomeNewBotSheet {...newBot.sheet} bots={bots} clientOf={clientOf} />
        <ComputerSheet
          computer={
            actionTarget && {
              host: actionTarget,
              ...classifyHomeHostConnection(actionTarget, data, t),
              path: data.hostConnections[actionTarget.id]?.path ?? 'lan',
              worktreeInfo: data.worktreeInfo[actionTarget.id],
              needsYou: data.needsYouByHost[actionTarget.id] ?? 0
            }
          }
          onOpen={openDestination}
          onRouteChanged={refreshHostClient}
          actionsFor={(host) =>
            getHostListActionSheetActions({
              host,
              state: resolveHomeHostConnectionState(
                host.id,
                data.hostStates[host.id],
                data.autoConnectHostIds
              ),
              hasEverConnected: (data.hostLastConnected[host.id] ?? null) != null,
              onDismiss: () => setActionTarget(null),
              onReconnect: (hostId) => void forceReconnectHost?.(hostId),
              onDisconnect: disconnectHostClient,
              onDiagnostics: (hostId) =>
                data.router.push({ pathname: '/connection-log', params: { hostId } }),
              onEdit: openMobileHostEdit,
              onRemove: (target) => setConfirmRemove(target),
              t
            })
          }
          onClose={() => setActionTarget(null)}
        />
        <ConfirmModal
          visible={confirmRemove != null}
          title={t('home.screen.removeComputerTitle', 'Remove computer')}
          message={t(
            'home.screen.removeComputerMessage',
            'Remove “{{name}}”? You can pair it again later.',
            {
              name: confirmRemove?.name
            }
          )}
          confirmLabel={t('common.remove', 'Remove')}
          destructive
          onConfirm={() => void handleRemove()}
          onCancel={() => setConfirmRemove(null)}
        />
      </SafeAreaView>
    </GestureHandlerRootView>
  )
}

const stylesSheet = themedStyleSheet((colors) => ({
  // Settings' grouped grey, so Home's white groups read in light.
  container: { flex: 1, backgroundColor: colors.groupedPage },
  fill: { flex: 1 }
}))
