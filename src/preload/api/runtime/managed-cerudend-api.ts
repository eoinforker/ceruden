/** Managed cerudend servers over SSH; desktop-only, so web clients leave it undefined. */
import { ipcRenderer } from 'electron'
import type {
  CerudendDeltaMovePreview,
  CerudendDeltaMoveResult,
  CerudendManagedCancelStopResult,
  CerudendManagedConversionResult,
  CerudendManagedDeployResult,
  CerudendManagedForgetResult,
  CerudendManagedPastLiveTerminals,
  CerudendManagedPendingMigrationRow,
  CerudendManagedRecoveryResult,
  CerudendManagedRestartResult,
  CerudendManagedStaleLockReclaimRequest,
  CerudendManagedStaleLockReclaimResult,
  CerudendManagedRollbackResult,
  CerudendManagedRuntimeStatus,
  CerudendManagedStopResult
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type { PublicKnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  RuntimeSshAccessLinkRequest,
  RuntimeSshAccessUnlinkRequest
} from '../../../shared/remote-runtime/host-catalog/runtime-ssh-access'

export type ManagedCerudendPreloadApi = {
  deploy: (args: {
    name: string
    sshTargetId: string
    force?: boolean
  }) => Promise<CerudendManagedDeployResult>
  /** `terminalCensus: false` skips asking the host for its terminal count. */
  getStatus: (args: {
    selector: string
    terminalCensus?: false
  }) => Promise<CerudendManagedRuntimeStatus>
  update: (args: {
    selector: string
    force?: boolean
    pastLiveTerminals?: CerudendManagedPastLiveTerminals
  }) => Promise<CerudendManagedDeployResult>
  rollback: (args: { selector: string }) => Promise<CerudendManagedRollbackResult>
  recover: (args: {
    selector: string
    /** Restore the snapshot over state a rejected build changed; see CERUDEND_RECOVERY_CHANGED_STATE_CODE. */
    acceptChangedState?: boolean
  }) => Promise<CerudendManagedRecoveryResult>
  /** Restarts from this client's SSH session; refused while terminals run. */
  restart: (args: { selector: string }) => Promise<CerudendManagedRestartResult>
  /** Without `yes`, only reports whether the host's instance lock may be cleared. */
  reclaimStaleLock: (
    args: { selector: string } & CerudendManagedStaleLockReclaimRequest
  ) => Promise<CerudendManagedStaleLockReclaimResult>
  stop: (args: { selector: string }) => Promise<CerudendManagedStopResult>
  cancelStop: (args: { selector: string }) => Promise<CerudendManagedCancelStopResult>
  forget: (args: { selector: string }) => Promise<CerudendManagedForgetResult>
  linkSshAccess: (args: RuntimeSshAccessLinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  unlinkSshAccess: (args: RuntimeSshAccessUnlinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  convertSshHost: (args: {
    sshTargetId: string
    name: string
  }) => Promise<CerudendManagedConversionResult>
  listPendingMigrations: () => Promise<CerudendManagedPendingMigrationRow[]>
  previewDeltaMove: (args: { sshTargetId: string }) => Promise<CerudendDeltaMovePreview>
  moveDelta: (args: { sshTargetId: string }) => Promise<CerudendDeltaMoveResult>
  keepServerVersion: (args: { sshTargetId: string }) => Promise<void>
  /** "Move anyway": the next connect leaves what can't move on this desktop. */
  allowMoveLeavingBehind: (args: { sshTargetId: string }) => Promise<void>
}

export const managedCerudendApi: ManagedCerudendPreloadApi = {
  deploy: (args) => ipcRenderer.invoke('runtimeEnvironments:deployCerudend', args),
  getStatus: (args) => ipcRenderer.invoke('runtimeEnvironments:getCerudendStatus', args),
  update: (args) => ipcRenderer.invoke('runtimeEnvironments:updateCerudend', args),
  rollback: (args) => ipcRenderer.invoke('runtimeEnvironments:rollbackCerudend', args),
  recover: (args) => ipcRenderer.invoke('runtimeEnvironments:recoverCerudend', args),
  restart: (args) => ipcRenderer.invoke('runtimeEnvironments:restartCerudend', args),
  reclaimStaleLock: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:reclaimCerudendStaleLock', args),
  stop: (args) => ipcRenderer.invoke('runtimeEnvironments:stopCerudend', args),
  cancelStop: (args) => ipcRenderer.invoke('runtimeEnvironments:cancelCerudendStop', args),
  forget: (args) => ipcRenderer.invoke('runtimeEnvironments:forgetCerudend', args),
  linkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:linkSshAccess', args),
  unlinkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:unlinkSshAccess', args),
  convertSshHost: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:convertSshHostToManagedCerudend', args),
  listPendingMigrations: () =>
    ipcRenderer.invoke('runtimeEnvironments:listPendingCerudendMigrations'),
  previewDeltaMove: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:previewCerudendDeltaMove', args),
  moveDelta: (args) => ipcRenderer.invoke('runtimeEnvironments:moveCerudendDelta', args),
  keepServerVersion: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:keepCerudendServerVersion', args),
  allowMoveLeavingBehind: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:allowCerudendMoveLeavingBehind', args)
}
