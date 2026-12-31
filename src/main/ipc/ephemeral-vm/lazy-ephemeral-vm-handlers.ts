import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { app } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type { PluginService } from '../../plugins/plugin-service'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'

const EPHEMERAL_VM_STORE_FILES = [
  'ceruden-ephemeral-vm-runtimes.json',
  'ceruden-ephemeral-vm-runtimes-write-ahead.json'
] as const

export const EPHEMERAL_VM_IPC_CHANNELS = [
  'ephemeralVm:listRecipes',
  'ephemeralVm:listRecipeCatalog',
  'ephemeralVm:doctor',
  'ephemeralVm:provision',
  'ephemeralVm:cancelProvision',
  'ephemeralVm:publishPendingCheckouts',
  'ephemeralVm:listPendingCheckouts',
  'ephemeralVm:listCredentialEnvNames',
  'ephemeralVm:listRuntimes',
  'ephemeralVm:attachWorkspace',
  'ephemeralVm:cleanup',
  'ephemeralVm:stopCleanup',
  'ephemeralVm:forgetRuntime',
  'ephemeralVm:getCleanupCommand',
  'cloudComputer:status',
  'cloudComputer:saveKey',
  'cloudComputer:clearKey',
  'cloudComputer:setPreferences',
  'cloudComputer:list',
  'cloudComputer:sleep',
  'cloudComputer:remove',
  'cloudComputer:forget'
] as const

async function hasPersistedEphemeralVmState(userDataPath: string): Promise<boolean> {
  const checks = await Promise.all(
    EPHEMERAL_VM_STORE_FILES.map((file) =>
      access(join(userDataPath, file)).then(
        () => true,
        () => false
      )
    )
  )
  return checks.some(Boolean)
}

export function registerLazyEphemeralVmHandlers(
  store: Store,
  pluginService?:
    | PluginService
    | (() => PluginService | undefined | Promise<PluginService | undefined>)
): void {
  let startupReconciled = false
  const reconcileOnce = async (): Promise<void> => {
    if (startupReconciled) {
      return
    }
    startupReconciled = true
    const { reconcileInterruptedEphemeralVmProvisionsOnStartup } =
      await import('../../ephemeral-vm/runtime-provisioning-persistence')
    reconcileInterruptedEphemeralVmProvisionsOnStartup(app.getPath('userData'))
  }

  const watchUnfinished = async (): Promise<void> => {
    const { watchUnfinishedCloudComputers } =
      await import('../../cloud-computer/unfinished-cloud-computers')
    watchUnfinishedCloudComputers(store, app.getPath('userData'))
    const [{ checkForSleptCloudComputers }, { onRuntimeOwnedSshHostLost }] = await Promise.all([
      import('../../cloud-computer/slept-cloud-computers'),
      import('../ssh/ssh-renderer-broadcast')
    ])
    const checkSlept = (): void => checkForSleptCloudComputers(app.getPath('userData'))
    onRuntimeOwnedSshHostLost(checkSlept)
    checkSlept()
  }

  registerLazyIpcHandleGroup(EPHEMERAL_VM_IPC_CHANNELS, async (ipc) => {
    const [{ registerEphemeralVmHandlers }, { registerCloudComputerHandlers }] = await Promise.all([
      import('./ephemeral-vm'),
      import('./cloud-computer-handlers')
    ])
    registerCloudComputerHandlers(store, ipc)
    registerEphemeralVmHandlers(store, pluginService, ipc, {
      skipStartupReconcile: startupReconciled
    })
    startupReconciled = true
    await watchUnfinished()
  })

  // Only load ephemeral-VM reconciliation at startup if persisted VM state files exist on disk.
  void hasPersistedEphemeralVmState(app.getPath('userData'))
    .then((exists) => (exists ? reconcileOnce().then(watchUnfinished) : undefined))
    .catch(() => {})
}
