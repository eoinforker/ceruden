import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  CerudendManagedConversionResult,
  CerudendManagedPendingMigrationRow
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { listPendingManagedCerudendMigrations } from '../../../managed-server/lifecycle/cerudend-managed-migration-status'
import { convertSshTargetToManagedCerudend } from '../../../managed-server/lifecycle/cerudend-runtime-conversion'
import { conversionCollaborators } from '../../../managed-server/lifecycle/cerudend-runtime-conversion-wiring'
import { requiredString } from './cerudend-runtime-lifecycle-handlers'

export function registerCerudendRuntimeConversionHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:convertSshHostToManagedCerudend',
    (
      _event,
      args: { sshTargetId: string; name: string }
    ): Promise<CerudendManagedConversionResult> => {
      return convertSshTargetToManagedCerudend(getUserDataPath(), {
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        name: requiredString(args?.name, 'Server name'),
        ...conversionCollaborators()
      })
    }
  )
  ipc.handle(
    'runtimeEnvironments:listPendingCerudendMigrations',
    (): CerudendManagedPendingMigrationRow[] =>
      listPendingManagedCerudendMigrations(getUserDataPath())
  )
}
