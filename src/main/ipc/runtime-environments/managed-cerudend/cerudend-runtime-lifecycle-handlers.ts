import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type { CerudendManagedRuntimeStatus } from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { createManagedCerudendEnvironment } from '../../../managed-server/lifecycle/cerudend-runtime-deployment'
import { getManagedCerudendRuntimeStatus } from '../../../managed-server/lifecycle/cerudend-runtime-status'

export function registerCerudendRuntimeLifecycleHandlers(
  options: {
    getUserDataPath: () => string
  },
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:deployCerudend',
    async (_event, args: { name: string; sshTargetId: string; force?: boolean }) =>
      createManagedCerudendEnvironment(options.getUserDataPath(), {
        name: requiredString(args?.name, 'Server name'),
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        force: args?.force === true
      })
  )
  ipc.handle(
    'runtimeEnvironments:getCerudendStatus',
    (
      _event,
      args: { selector: string; terminalCensus?: false }
    ): Promise<CerudendManagedRuntimeStatus> =>
      getManagedCerudendRuntimeStatus(
        options.getUserDataPath(),
        requiredString(args?.selector, 'Server'),
        undefined,
        args?.terminalCensus === false ? { terminalCensus: false } : {}
      )
  )
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`)
  }
  return value.trim()
}
