import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { homedir } from 'node:os'
import { app, ipcMain, shell } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { spawnDetachedWithoutInheritance } from '@ceruden/process-host/isolated-detached-spawn'
import {
  CERUDEN_UNINSTALL_STEPS,
  type CerudenUninstallCommitPlanResult,
  type CerudenUninstallFinishAction,
  type CerudenUninstallPlan,
  type CerudenUninstallRunStepArgs
} from '../../shared/uninstall/ceruden-uninstall-types'
import { getClaudeAgentViewService } from '../claude/agent-view/agent-view-service'
import type { Store } from '../persistence/loading-store/store'
import { isHostUninstallFenced } from '../startup/quit/host-shutdown-state'
import { getLinuxRootPackageType } from '../updater/linux-package/linux-update-package-type'
import {
  findWindowsUninstaller,
  resolveCerudenInstallIdentity,
  type CerudenInstallIdentity
} from '../uninstall/ceruden-install-identity'
import { runCerudenUninstallStep } from '../uninstall/ceruden-uninstall-cleanup'
import {
  commitCerudenUninstall,
  prepareUninstallQuit,
  previewUninstall,
  runConfirmedTerminalStep,
  type UninstallHost,
  type UninstallPreview,
  type UninstallResult
} from '../uninstall/ceruden-uninstall-execution'
import {
  listCerudenUninstallSshHosts,
  removeCerudenUninstallSshHostHooks
} from '../uninstall/ceruden-uninstall-ssh-hosts'
import {
  reconcileUninstallDaemonExits,
  stopTerminalDaemonsForUninstall
} from '../daemon/providers/lifecycle/daemon-uninstall-shutdown'
import {
  isLocalTerminalDaemonLive,
  isTerminalDaemonTargetListed,
  listLocalTerminalDaemonTargets
} from '../daemon/launch/local-terminal-daemon-stop'
import { readLocalCliInstallStatus, removeLocalCliRegistration } from './cli'

function createHost(
  store: Store,
  pendingExits: Set<string>,
  identity: CerudenInstallIdentity,
  targets: readonly string[] = []
): UninstallHost {
  const userDataPath = app.getPath('userData')
  return {
    platform: process.platform,
    homeDir: homedir(),
    userDataPath,
    uid: process.getuid?.() ?? 0,
    identity,
    disableAgentStatusHooks: async () => {
      await store.updateSettingsAndFlush(
        { agentStatusHooksEnabled: false },
        { notifyListeners: true }
      )
      // Settle the agent-view disable so it can't rewrite the marker after cleanup deletes it.
      await getClaudeAgentViewService().reconcile(store.getSettings())
    },
    launchSettings: store.getSettings(),
    getCliStatus: readLocalCliInstallStatus,
    removeCli: removeLocalCliRegistration,
    listHosts: () => listCerudenUninstallSshHosts(userDataPath),
    removeHostHooks: (hostId) => removeCerudenUninstallSshHostHooks(userDataPath, hostId),
    listTerminalDaemonTargets: () => listLocalTerminalDaemonTargets(userDataPath),
    isTerminalDaemonLive: () => isLocalTerminalDaemonLive(userDataPath),
    stopTerminalDaemon: () => stopTerminalDaemonsForUninstall(userDataPath, targets, pendingExits)
  }
}

async function openWindowsUninstaller(appPath: string | null): Promise<void> {
  const uninstaller =
    process.platform === 'win32' && appPath ? await findWindowsUninstaller(appPath) : null
  if (!appPath || !uninstaller) {
    throw new Error('The Ceruden uninstaller was not found.')
  }
  const child = spawnDetachedWithoutInheritance({ program: uninstaller, args: [], cwd: appPath })
  child.unref()
  // Quit only once it starts; a refused launch rejects to Settings' error toast.
  await once(child, 'spawn')
}

export function registerCerudenUninstallHandlers(
  store: Store,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const previews = new Map<string, UninstallPreview>()
  const queue = new Map<string, Promise<void>>()
  const serialize = <T>(operation: () => Promise<T>) =>
    runKeyedSerializedOperation(queue, 'uninstall', operation)
  let committed: UninstallPreview | null = null
  let reconfirming: CerudenUninstallPlan | null = null
  // Track draining processes across plans, never a shutdown refused for an ownership mismatch.
  const pendingExits = new Set<string>()
  const reconcileExits = async (listed: readonly string[]): Promise<void> => {
    for (const target of pendingExits) {
      if (!isTerminalDaemonTargetListed(target, listed)) {
        await reconcileUninstallDaemonExits([target], listed)
        pendingExits.delete(target)
      }
    }
  }
  const rememberPlan = async (preview: UninstallPreview): Promise<CerudenUninstallPlan> => {
    // An inconclusive listing says nothing about pending PIDs. Finish still checks every exit.
    if (preview.plan.terminalDaemon?.state !== 'needs-user') {
      await reconcileExits(preview.targets)
    }
    const plan = { ...preview.plan, planId: randomUUID() }
    // After validation releases its temporary fence, only a started cleanup remains fenced.
    if (isHostUninstallFenced()) {
      previews.clear()
      committed = null
      reconfirming = plan
    }
    previews.set(plan.planId, { ...preview, plan })
    const oldest = previews.keys().next().value
    if (previews.size > 16 && oldest) {
      previews.delete(oldest)
    }
    return plan
  }
  const requireCommitted = (planId: string): UninstallPreview => {
    if (!committed || !planId || committed.plan.planId !== planId) {
      throw new Error('Uninstall plan expired. Refresh and confirm again.')
    }
    return committed
  }
  const recordResult = async ({
    status,
    preview
  }: UninstallResult): Promise<CerudenUninstallCommitPlanResult> => {
    if (status === 'reconfirm') {
      return { status, plan: await rememberPlan(preview) }
    }
    previews.clear()
    reconfirming = null
    committed = preview
    return { status, plan: preview.plan }
  }

  ipc.handle('cerudenUninstall:getPlan', () =>
    serialize(async () => {
      if (committed) {
        return { ...committed.plan, completed: true }
      }
      if (reconfirming) {
        return reconfirming
      }
      const identity = await resolveCerudenInstallIdentity({
        platform: process.platform,
        isPackaged: app.isPackaged,
        exePath: app.getPath('exe'),
        homeDir: homedir(),
        env: process.env,
        linuxPackageType: process.platform === 'linux' ? getLinuxRootPackageType() : null
      })
      return rememberPlan(await previewUninstall(createHost(store, pendingExits, identity)))
    })
  )

  ipc.handle('cerudenUninstall:commitPlan', (event, planId: string) =>
    serialize(async () => {
      const approved = previews.get(planId)
      if (!approved) {
        throw new Error('Uninstall plan expired. Refresh and confirm again.')
      }
      const host = createHost(store, pendingExits, approved.plan, approved.targets)
      const result = await commitCerudenUninstall(approved, host, (plan, step) => {
        try {
          event.senderFrame?.send('cerudenUninstall:progress', plan, step)
        } catch {
          // The originating window can close while cleanup continues.
        }
      })
      const recorded = await recordResult(result)
      previews.delete(planId)
      return recorded
    })
  )

  ipc.handle(
    'cerudenUninstall:runStep',
    (_event, args: CerudenUninstallRunStepArgs & { planId: string }) =>
      serialize(async () => {
        if (!CERUDEN_UNINSTALL_STEPS.includes(args?.step)) {
          throw new Error(`Unknown uninstall step: ${String(args?.step)}`)
        }
        const approved = requireCommitted(args.planId)
        const host = createHost(store, pendingExits, approved.plan, approved.targets)
        if (args.step === 'terminal-daemon') {
          const result = await runConfirmedTerminalStep(approved, host)
          if (!result.preview.plan.terminalDaemon) {
            await reconcileExits([])
          }
          return recordResult(result)
        }
        const only = Array.isArray(args.only)
          ? args.only.filter((id): id is string => typeof id === 'string')
          : undefined
        let plan = await runCerudenUninstallStep(approved.plan, args.step, host, only)
        if (
          args.step === 'agent-hooks' &&
          plan.agents.every((agent) => agent.state === 'removed')
        ) {
          plan = await runCerudenUninstallStep(plan, 'hook-scripts', host)
        }
        return recordResult({ status: 'committed', preview: { ...approved, plan } })
      })
  )

  ipc.handle(
    'cerudenUninstall:finish',
    (_event, action: CerudenUninstallFinishAction, planId: string) =>
      serialize(async (): Promise<CerudenUninstallPlan | null> => {
        const approved = requireCommitted(planId)
        const { plan } = approved
        if (action === 'reveal-app') {
          if (plan.appPath) {
            shell.showItemInFolder(plan.appPath)
          }
          return null
        }
        if (action === 'open-windows-uninstaller' || action === 'quit') {
          const host = createHost(store, pendingExits, plan)
          const result = await prepareUninstallQuit(approved, host)
          if (result.preview.plan.terminalDaemon) {
            return (await recordResult(result)).plan
          }
          await reconcileExits([])
          if (action === 'open-windows-uninstaller') {
            await openWindowsUninstaller(plan.appPath)
          }
          app.quit()
        }
        return null
      })
  )
}
