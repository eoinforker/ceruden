import type { AgentHookServer } from '../../../agent-hooks/server/agent-hook-server'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { currentSystemBootId } from '../../../system/system-boot'
import type { CerudenRuntimeService } from '../../ceruden-runtime'
import { AgentRestartManifestStore, type AgentRestartManifestEntry } from './agent-restart-manifest'
import { restoreInterruptedAgentsAfterRestart } from './restore-agents-after-restart'

export type WireAgentRestartManifestArgs = {
  userDataPath: string
  runtime: CerudenRuntimeService
  agentHookServer: AgentHookServer
  getSettings: () => Partial<Pick<GlobalSettings, 'agentRestartResumePolicy' | 'notifications'>>
  registerCleanup: (cleanup: () => Promise<void> | void) => void
}

/**
 * Keeps the atomic agent restart manifest up to date on every hook state change and runs
 * post-reboot recovery once push notifications are ready so phones receive a restart summary.
 */
export function wireCerudendAgentRestartManifest(args: WireAgentRestartManifestArgs): void {
  const manifestStore = new AgentRestartManifestStore({
    userDataPath: args.userDataPath,
    bootId: currentSystemBootId()
  })

  const startPaneFromEntry = async (entry: AgentRestartManifestEntry): Promise<boolean> => {
    const parsed = parsePaneKey(entry.paneKey)
    if (!parsed) {
      return false
    }
    const started = await args.runtime.ensureRestoredPaneStarted(
      {
        worktreeId: entry.worktreeId,
        tabId: parsed.tabId,
        leafId: parsed.leafId
      },
      { automatic: true }
    )
    return started !== null
  }

  // Run recovery against the previous boot's manifest before live hooks start overwriting it.
  const recoveryReady = restoreInterruptedAgentsAfterRestart({
    manifestStore,
    policy: args.getSettings().agentRestartResumePolicy ?? 'ask',
    resumeAgentPane: startPaneFromEntry,
    reopenShellFallback: async (entry) => {
      await startPaneFromEntry(entry)
    },
    dispatchRestartNotice: (notice) => {
      args.runtime.dispatchOwnerNotice(
        {
          id: 'agent-restart-resume',
          title: notice.title,
          body: notice.body
        },
        args.getSettings().notifications
      )
    }
  }).catch((error) => {
    console.warn('[runtime] Failed to restore interrupted agents after restart:', error)
  })

  const unsubscribeEnriched = args.agentHookServer.subscribeEnrichedStatus((entry) => {
    const { paneKey, worktreeId } = entry
    const agentType = entry.payload.agentType
    if (!paneKey || !worktreeId || !agentType) {
      return
    }
    void recoveryReady.then(() =>
      manifestStore
        .recordLiveAgent({
          paneKey,
          worktreeId,
          workspacePath: worktreeId,
          cwd: worktreeId,
          agentType,
          conversationId: entry.providerSession?.id ?? null,
          providerSessionKey: entry.providerSession?.key
        })
        .catch((error) => {
          console.warn('[runtime] Failed to update agent restart manifest:', error)
        })
    )
  })

  const unsubscribeClear = args.agentHookServer.subscribePaneStatusClear((clear) => {
    if (!('paneKey' in clear) || !clear.paneKey) {
      return
    }
    const { paneKey } = clear
    void recoveryReady.then(() => manifestStore.markCleanlyStopped(paneKey).catch(() => undefined))
  })

  const unsubscribeDrop = args.agentHookServer.subscribeStatusDrop((paneKey) => {
    void recoveryReady.then(() => manifestStore.markCleanlyStopped(paneKey).catch(() => undefined))
  })

  args.registerCleanup(async () => {
    unsubscribeEnriched()
    unsubscribeClear()
    unsubscribeDrop()
    await manifestStore.markAllCleanlyStopped().catch(() => undefined)
  })
}
