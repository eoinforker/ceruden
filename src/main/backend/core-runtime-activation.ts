import type { BackendCoreHost } from './core-runtime'
import type { CerudendHandle } from '../cerudend/serve-startup/cerudend-start-contract'
import type { BackendCoreProfileShutdown } from './core-profile-shutdown'
import { attachBackendDaemonRelayAfterStore, prepareBackendDaemon } from './core-daemon-startup'
import { prepareWorktreeRemovalsForStore } from '../workspaces/removal/worktree-removal-records-load'
import { worktreeRemovalLifetime } from '../workspaces/removal/worktree-removal-lifetime'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import {
  describeCerudendBindExposure,
  resolveCerudendBindHost
} from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-bind-address'
import {
  startCerudendAgentSessionRecordStoreOpen,
  stopCerudendStructuredAgentSessions
} from '../cerudend/host-lifecycle/cerudend-lifecycle'
import type { BackendServiceCleanup } from './service-composition'
import { closeRemoteServerUpdater } from '../runtime/hosts/management/remote-server-updater'
import { bindCerudendStopTerminalAdmission } from '../cerudend/host-lifecycle/managed-stop/cerudend-stop-terminal-admission'
import { beginCerudendIdleExit } from '../cerudend/host-lifecycle/idle-exit/cerudend-managed-idle-exit-host'
import {
  cerudendSchedulersKeepHostBusy,
  startCerudendSchedulers
} from '../cerudend/host-runtime/cerudend-schedulers'
import {
  changedAiVaultSearchSettings,
  type AiVaultSearchSettings
} from '../../shared/ai-vault/search/ai-vault-search-settings'
import { adoptWslHostLoginEnvironmentLogged } from '../cerudend/host-runtime/cerudend-wsl-host-login-environment'
import { createCerudendStartupTimingForHost } from '../cerudend/diagnostics/cerudend-startup-timing'
import { restoreCerudendTerminalAuthority } from '../cerudend/host-runtime/cerudend-restored-terminal-authority'
import { installCerudendFeatureReadiness } from '../runtime/rpc/startup/cerudend-readiness'
import { isAgentStatusHooksEnabled } from '../../shared/agent-hook-listener/configuration/agent-status-hooks-setting'
import {
  commitCerudendCandidateWithHealth,
  cerudendCandidateUncommitted
} from '../cerudend/host-lifecycle/cerudend-supervisor-channel'
import { installCerudendConnectorHost } from '../cerudend/cerudend-ceruden-account'
import {
  attachCerudendRuntimeServices,
  maintainCerudendOrchestrationDbAtQuit,
  publishCerudendRuntimeGraph,
  registerCerudendRuntimeShutdownSteps,
  repairCerudendDuplicatePtyPanes,
  startCerudendHostSearchAndModels,
  startCerudendManagedRuntimeReleases,
  sweepCerudendWorktreeTrashAfterStartup
} from '../cerudend/host-runtime/cerudend-runtime-attachments'

export async function activateBackendRuntime(
  host: BackendCoreHost,
  registerCleanup: (cleanup: BackendServiceCleanup) => void,
  profileShutdown: BackendCoreProfileShutdown,
  setObservabilityCleanup: (close: () => Promise<void>) => void
): Promise<Pick<CerudendHandle, 'readiness'>> {
  const { time: timed, report } = createCerudendStartupTimingForHost(host.onProgress)
  // Overlap login-shell probing with imports and store startup.
  const loginEnvironment = adoptWslHostLoginEnvironmentLogged()
  let daemonStartup: Promise<unknown> = host.behindFastWindow
    ? Promise.resolve()
    : (await prepareBackendDaemon(loginEnvironment, timed, registerCleanup)).ready
  const { attachSharedRuntimeHostPorts, bindSharedRuntimeAgentHooks, createSharedCerudenRuntime } =
    await import('./shared-runtime-construction')
  const { createCerudendRuntimeRpcServer } =
    await import('../cerudend/host-runtime/cerudend-runtime-rpc')
  const { registerHeadlessPtyRuntime } = await import('../ipc/pty/register-headless-runtime')
  const { getLocalPtyProvider } = await import('../ipc/pty/provider/registry')
  const { installCerudendObservability } =
    await import('../cerudend/diagnostics/cerudend-observability')
  setObservabilityCleanup(installCerudendObservability())
  const { ServeReadinessPublisher } = await import('../server/serve-readiness')
  const { servePublishMode } = await import('../server/serve-pairing-readiness')
  const { buildCerudendServeReadiness } =
    await import('../cerudend/serve-startup/cerudend-serve-readiness')
  const { createCerudendProfileStateStartup } =
    await import('../cerudend/profile-state/cerudend-profile-state-startup')
  const { daemonOwnsFreshPersistentPtys, getDaemonProvider } =
    await import('../daemon/providers/lifecycle/daemon-provider-state')
  const { resolveDaemonSessionScrollbackRows } =
    await import('../daemon/sessions/daemon-session-scrollback-window')
  const { collectCerudendHealth } = await import('../cerudend/diagnostics/cerudend-health')
  const { agentHookServer } = await import('../agent-hooks/server/agent-hook-server')
  await import('../agent-hooks/installation/managed-agent-hook-controls')
  const { installHookStatusSessionTabsRepublish } =
    await import('../agent-hooks/runtime/hook-status-session-tabs-republish')
  const {
    startCerudendAgentHookServer,
    startCerudendManagedAgentHooks,
    stopCerudendAgentListeners
  } = await import('../cerudend/host-runtime/cerudend-managed-agent-hooks')
  const { AgentStatusObservedPaneIdentities, AgentStatusObservedPaneIdentityCapture } =
    await import('../runtime/terminal/identity/agent-status-observed-pane-identity')

  const { disposeWatcherProcessAndWait } =
    await import('../ipc/filesystem/watcher-process/parcel-watcher-process')

  let uninstallHookStatusRepublish = (): void => {}
  let uninstallObservedStatusIdentity = (): void => {}
  // Cleanups run in reverse: RPC, then recovery and watchers, then the final flush; the daemon
  // disconnect, registered above, runs last.
  // Registered first so it runs after every consumer of the orchestration database has stopped: a reclaim
  // commit while one still reads would rebuild its history caches on this thread.
  let returnFreePagesAtStop: (() => Promise<void>) | undefined
  registerCleanup(({ failed }) => (failed ? undefined : returnFreePagesAtStop?.()))
  registerCleanup(() => stopCerudendAgentListeners(agentHookServer))
  registerCleanup(() => uninstallHookStatusRepublish())
  registerCleanup(() => uninstallObservedStatusIdentity())
  registerCleanup(profileShutdown.finalize)
  registerCleanup(stopCerudendStructuredAgentSessions)
  registerCleanup(() => disposeWatcherProcessAndWait())
  // An update's download, staging and collection must not outlive the host that started them.
  registerCleanup(closeRemoteServerUpdater)
  const { startCerudendDesktopPushService } =
    await import('../cerudend/host-runtime/cerudend-desktop-push')

  const runtimeUserDataPath = getAppEnvironment().getPath('userData')
  const { isEventLoopDelayProbeEnabled, startEventLoopDelayProbe } =
    await import('../diagnostics/event-loop-delay-probe')
  if (!host.behindFastWindow || isEventLoopDelayProbeEnabled(process.env)) {
    startEventLoopDelayProbe('cerudend', runtimeUserDataPath)
  }
  await timed('cli-launcher', () => host.prepareCliLauncher()).catch((error: unknown) => {
    console.warn('[cerudend] Could not prepare the profile CLI launcher', error)
  })
  const idleExitStartup = beginCerudendIdleExit(runtimeUserDataPath)
  const { applyCerudendSessionScannerIdleTimeout } =
    await import('../cerudend/host-runtime/cerudend-session-scanner-idle')
  await applyCerudendSessionScannerIdleTimeout(host.behindFastWindow)
  // Initialize sealing before Store load unseals protected settings.
  await timed('secret-store', () => host.prepareSecrets(runtimeUserDataPath))
  const { store: profileStore, authority: profileStateAuthority } = await timed('profile', () =>
    createCerudendProfileStateStartup(runtimeUserDataPath, {
      behindFastWindow: host.behindFastWindow
    })
  )
  profileShutdown.store = profileStore
  await host.prepareFirstRunEducation?.(profileStore)
  ;({ ready: daemonStartup } = await attachBackendDaemonRelayAfterStore({
    behindFastWindow: host.behindFastWindow === true,
    daemonStartup,
    store: profileStore,
    loginEnvironment,
    timed,
    registerCleanup
  }))
  const { installCerudendUsageService } =
    await import('../cerudend/host-runtime/cerudend-usage-service')
  const usageClients = installCerudendUsageService(
    profileStore,
    runtimeUserDataPath,
    registerCleanup
  )
  registerCleanup(() => worktreeRemovalLifetime.close())
  await timed('worktree-removals', () => prepareWorktreeRemovalsForStore(profileStore))
  const observedPaneIdentities = new AgentStatusObservedPaneIdentities()
  const observedStatusCapture = new AgentStatusObservedPaneIdentityCapture(observedPaneIdentities)
  uninstallObservedStatusIdentity = observedStatusCapture.subscribe(agentHookServer)
  const { startCerudendStats } = await import('../cerudend/host-runtime/cerudend-stats')
  const stats = startCerudendStats(
    runtimeUserDataPath,
    agentHookServer,
    registerCleanup,
    profileStore
  )
  await startCerudendAgentHookServer(agentHookServer, {
    env: host.agentHookEnv ?? 'production',
    userDataPath: runtimeUserDataPath,
    endpointNamespace: host.agentHookEndpointNamespace,
    statusHooksEnabled: isAgentStatusHooksEnabled(profileStore.getSettings()),
    holdIngress: cerudendCandidateUncommitted()
  })

  // Reconcile, daemon and runtime all consume this environment.
  await timed('login-env-wait', () => loginEnvironment)
  const managedAgentHooks = startCerudendManagedAgentHooks(
    profileStore,
    (enabled) => agentHookServer.setStatusHooksEnabled(enabled),
    registerCleanup
  )

  // Boots the chat writer during the daemon wait, after login env; restoration consumes this attempt.
  const { installLegacyJournalRetirementRelay } =
    await import('../native-chat/agent-session-journal/journal-legacy-retirement-relay')
  registerCleanup(installLegacyJournalRetirementRelay())
  const chatJournal = await startCerudendAgentSessionRecordStoreOpen(profileStore)

  // Install the daemon provider before PTY handlers can route their first call.
  await daemonStartup

  // Runtime constructor callbacks use this index only after it is installed.
  let sessionSearch: { apply(settings: AiVaultSearchSettings): void; dispose(): void } | null = null
  const { cerudendCodexAccountHomes } =
    await import('../cerudend/account-launch/cerudend-codex-account-homes')
  const getSettings = () => profileStore.getSettings()
  const codexAccountHomes = cerudendCodexAccountHomes(getSettings, registerCleanup)

  // Gates open where each phase finishes today; RPC starts after all of them.
  const featureReadiness = installCerudendFeatureReadiness()
  const { createCerudendAccountServices } =
    await import('../cerudend/account-launch/cerudend-account-services')
  const accountLaunch = createCerudendAccountServices({
    store: profileStore,
    setClaudeStatusLineListener: (listener) =>
      agentHookServer.setClaudeStatusLineListener(listener),
    registerCleanup,
    clientCodexHomes: codexAccountHomes
  })
  const { loadAgentSessionClaimSigner } =
    await import('../runtime/agent-session/ownership/agent-session-claim-identity')
  const { createCerudendPairedEnvironmentOptions } =
    await import('../cerudend/host-runtime/cerudend-paired-environment-options')
  const pairedEnvironments = createCerudendPairedEnvironmentOptions()
  // A headless host runs its connectors and automations from startup.
  await (await import('../runtime/construction/bot-subsystems-slot')).loadBotSubsystems()
  const getAdditionalCodexHomePaths = (): readonly string[] =>
    codexAccountHomes.listSessionHomes().concat(accountLaunch?.listCodexSessionHomes() ?? [])
  const { runtime } = createSharedCerudenRuntime({
    store: profileStore,
    stats,
    agentSessionClaimSigner: loadAgentSessionClaimSigner(runtimeUserDataPath, runtimeUserDataPath),
    agentHookServer,
    observedPaneIdentities,
    legacyStructuredSessionTabIds: chatJournal.open.legacySessionTabIds,
    accounts: {
      getAdditionalAiVaultCodexHomePaths: getAdditionalCodexHomePaths,
      ...accountLaunch?.runtimeDeps
    },
    pairedEnvironments: pairedEnvironments.runtimeOptions,
    desktopHost:
      host.desktopTerminal ??
      (host.behindFastWindow ? { getDesktopWindowStatus: () => 'openable' } : undefined),
    ptyHost: {
      canRecoverPersistentLocalPtys: () => getDaemonProvider() !== null,
      areFreshLocalPtysPersistent: () => daemonOwnsFreshPersistentPtys(),
      headlessTerminalScrollbackRows: resolveDaemonSessionScrollbackRows()
    },
    applySessionSearchSettings: (before, after) => {
      const next = changedAiVaultSearchSettings(before, after)
      if (next) {
        sessionSearch?.apply(next)
      }
    }
  })
  bindCerudendStopTerminalAdmission(runtime.terminalUpdateAdmission)
  profileShutdown.paneGrids = profileShutdown.paintLedger = runtime
  runtime.beginStructuredAgentSessionStartupOpen(chatJournal.maintenanceAfter, chatJournal.open)
  const relay = await attachCerudendRuntimeServices({
    runtime,
    store: profileStore,
    userDataPath: runtimeUserDataPath,
    registerCleanup,
    attachAccounts: () => accountLaunch?.attachToRuntime(runtime),
    behindFastWindow: host.behindFastWindow
  })
  // Restore prior desktop-pushed account selection before automations or CLI launches.
  const { restoreCerudendHostAccountLaunchEnv } =
    await import('../cerudend/account-launch/cerudend-host-account-launch-env-store')
  restoreCerudendHostAccountLaunchEnv(runtime, runtimeUserDataPath)
  featureReadiness.open('accounts')
  sessionSearch = await startCerudendHostSearchAndModels(profileStore, runtimeUserDataPath)
  featureReadiness.open('sessionSearch')
  await repairCerudendDuplicatePtyPanes(profileStore, runtime)

  // Status changes must republish session.tabs to paired clients.
  const getRuntime = () => runtime
  uninstallHookStatusRepublish = installHookStatusSessionTabsRepublish(agentHookServer, getRuntime)
  registerCleanup(runtime.attachAgentStatusStore(agentHookServer))
  host.installDesktopAgentStatusPublisher?.(runtime, agentHookServer, registerCleanup)

  // Headless registration threads Store into persistence; account homes prefer client then host selection.
  // WSL has no host selection and keeps the desktop-prepared environment.
  await registerHeadlessPtyRuntime(
    runtime,
    async (target, launchEnv, context) =>
      (await codexAccountHomes.selectLaunchHome(target, launchEnv, context)) ??
      (accountLaunch ? accountLaunch.prepareCodexHome(target, launchEnv, context) : null),
    getSettings,
    accountLaunch?.prepareClaudeAuth,
    profileStore,
    accountLaunch?.prepareCodexSessionResume,
    host.desktopTerminal
  )

  // Recover browser/orchestration authority before clients attach to the runtime graph.
  attachSharedRuntimeHostPorts(runtime, {})

  await restoreCerudendTerminalAuthority(runtime, timed, featureReadiness)
  runtime.agentTransitions.seedRestoredRows()
  void runtime.sidebarFacts?.reconcileSortStampTiers(getLocalPtyProvider())

  registerCerudendRuntimeShutdownSteps(runtime, profileStore, registerCleanup)
  returnFreePagesAtStop = () => maintainCerudendOrchestrationDbAtQuit(runtime)
  // Recovery establishes terminal/dispatch identities before fencing observations; replay startup statuses into the resume recorder too.
  const hooks = bindSharedRuntimeAgentHooks(
    runtime,
    agentHookServer,
    observedPaneIdentities,
    observedStatusCapture
  )
  registerCleanup(hooks)
  await publishCerudendRuntimeGraph(runtime)

  const connector = await installCerudendConnectorHost(runtime, profileStore, registerCleanup)

  const bindHost = resolveCerudendBindHost(host.options.bind)
  const rpc = createCerudendRuntimeRpcServer(runtime, runtimeUserDataPath, host.options, bindHost)
  pairedEnvironments.bindRpc(rpc)
  runtime.setAgentSenderPeerKey(() => rpc.getE2EEPublicKey())
  // Stop RPC before cleanup can tear down writers and runtime state.
  registerCleanup(() => rpc.stop())
  await timed('rpc', () => rpc.start())
  // Nothing below may reach a client until a candidate's supervisor has durably committed it.
  const collectHealth = await commitCerudendCandidateWithHealth(
    () =>
      collectCerudendHealth(
        getAppEnvironment().getVersion(),
        profileStateAuthority,
        idleExitStartup.previousIdleStop
      ),
    () => ({
      pid: process.pid,
      runtimeId: runtime.getRuntimeId(),
      boundEndpoint: rpc.getWebSocketEndpoint()
    })
  )
  rpc.openCommittedAdmission()
  await agentHookServer.openHeldIngress()
  worktreeRemovalLifetime.resume(() => runtime.finishInterruptedWorktreeRemovals())
  sweepCerudendWorktreeTrashAfterStartup(profileStore, worktreeRemovalLifetime.signal)
  const { automations } = startCerudendSchedulers(
    runtime,
    profileStore,
    usageClients,
    registerCleanup,
    host.behindFastWindow
  )
  connector.connect()
  relay.start(rpc)
  startCerudendDesktopPushService(runtime, rpc)
  console.error(`[cerudend] ${describeCerudendBindExposure(bindHost)}`)

  const readiness = await buildCerudendServeReadiness({
    options: host.options,
    runtimeId: runtime.getRuntimeId(),
    rpc,
    collectHealth
  })

  await new ServeReadinessPublisher().publish(readiness, servePublishMode(host.options))
  // Background chat-journal maintenance, CI-line watches and runtime release reclaim start once this host is serving.
  chatJournal.serving(runtime)
  await startCerudendManagedRuntimeReleases(runtime, host.behindFastWindow)
  report()
  managedAgentHooks.readinessPublished()

  await idleExitStartup.start({
    rpc,
    agentStates: () => agentHookServer.getStatusSnapshot(),
    hasStagedMigration: () => profileStore.hasStagedCerudendMigrationCatalog(),
    automationsBusy: () => cerudendSchedulersKeepHostBusy(runtime, profileStore),
    emulatorsBusy: async () =>
      (await runtime.getEmulatorBridge()?.hasLiveManagedSessions()) ?? false,
    registerCleanup
  })
  host.exposeRuntime?.(runtime, profileStore, { stats, automations, getAdditionalCodexHomePaths })
  return { readiness }
}
