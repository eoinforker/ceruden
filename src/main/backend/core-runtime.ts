import type { BackendTerminalIpcHost } from './backend-terminal-ipc-host'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { startCerudendWithHost } from '../cerudend/host-lifecycle/cerudend-lifecycle'
import type {
  CerudendHandle,
  CerudendOptions
} from '../cerudend/serve-startup/cerudend-start-contract'
import type { AutomationService } from '../automations/automation-service'
import type { AgentHookServer } from '../agent-hooks/server/agent-hook-server'
import type { Store } from '../persistence/loading-store/store'
import type { CerudenRuntimeService } from '../runtime/ceruden-runtime'
import type { StatsCollector } from '../stats/collector'
import { activateBackendServices, type BackendServiceCleanup } from './service-composition'
import { BackendCoreProfileShutdown } from './core-profile-shutdown'

export type BackendExposedCoreServices = {
  stats: StatsCollector
  automations: AutomationService
  getAdditionalCodexHomePaths: () => readonly string[]
}

export type BackendCoreHost = {
  desktopTerminal?: BackendTerminalIpcHost['desktopTerminal']
  userDataPath: string
  supervised: boolean
  options: CerudendOptions
  behindFastWindow?: boolean
  onInstanceLockAcquired?: (instance: CerudendHandle['managedStop']['instance']) => void
  agentHookEnv?: 'development' | 'production'
  agentHookEndpointNamespace?: string
  installDesktopAgentStatusPublisher?(
    runtime: CerudenRuntimeService,
    agentHookServer: AgentHookServer,
    registerCleanup: (cleanup: BackendServiceCleanup) => void
  ): void
  prepareCliLauncher(): Promise<void>
  prepareSecrets(userDataPath: string): Promise<void>
  prepareFirstRunEducation?(store: Store): Promise<void> | void
  runQuitHandlers(): void
  onProgress?(stage: string): void
  exposeRuntime?(
    runtime: CerudenRuntimeService,
    store: Store,
    services: BackendExposedCoreServices
  ): void
}

export async function startBackendCore(host: BackendCoreHost): Promise<CerudendHandle> {
  const { userDataPath } = host
  let closeObservability = (): Promise<void> => Promise.resolve()
  const profileShutdown = new BackendCoreProfileShutdown()
  const { readiness, instance, stop } = await startCerudendWithHost(
    userDataPath,
    (registerCleanup) =>
      activateBackendServices({
        supervised: host.supervised,
        registerCleanup,
        activate: async (cleanup) => {
          const { activateBackendRuntime } = await import('./core-runtime-activation')
          return activateBackendRuntime(host, cleanup, profileShutdown, (close) => {
            closeObservability = close
          })
        }
      }),
    async () => {
      try {
        host.runQuitHandlers()
      } finally {
        // Close after quit handlers, including failed ones, so their spans reach disk.
        const closing = closeObservability()
        closeObservability = () => Promise.resolve()
        await closing
      }
    },
    profileShutdown.checkpoint,
    // An engine a window started for itself; that window shows the pages.
    host.options.stopWithOwner === true,
    host.behindFastWindow || host.onInstanceLockAcquired
      ? {
          behindFastWindow: host.behindFastWindow,
          onInstanceLockAcquired: host.onInstanceLockAcquired
        }
      : undefined
  )
  const version = getAppEnvironment().getVersion()
  return {
    readiness,
    managedStop: { version, runtimeId: readiness.runtimeId, instance },
    stop
  }
}
