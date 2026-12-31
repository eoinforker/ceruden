// Plain-Node runtime entrypoint loaded by `ceru serve --supervise` update helpers after electron-vite replaces out/main.
export { evaluateCerudendActivation } from './activation/cerudend-activation-gate'
export {
  resolveCerudendActivationReadinessTimeout,
  withCerudendActivationLock
} from './activation/cerudend-activation-lock'
export {
  CERUDEND_ACTIVATION_FILENAME,
  withActivatedVersion
} from './activation/cerudend-activation-record'
export { CERUDEND_ACTIVATION_TRANSACTION_DIRNAME } from './activation/cerudend-activation-transaction'
export { captureCerudendActivationSnapshot } from './activation/cerudend-activation-snapshot-capture'
export {
  readCerudendCandidateProcess,
  cerudendCandidateWasLastOwner,
  stopRecordedCerudendCandidate
} from './activation/cerudend-foreground-candidate-process'
export { putTransactionIncumbentBack } from './activation/cerudend-transaction-incumbent'
export {
  readCerudendActivationRecordStrict,
  writeCerudendActivationRecord
} from './activation/cerudend-activation-record-store'
export { recoverInterruptedCerudendActivation } from './activation/cerudend-activation-recovery'
export { writeCerudendActivationTransaction } from './activation/cerudend-activation-transaction-store'
export {
  createCerudendActivationTransaction,
  withCerudendActivationCandidateProcess,
  withCerudendActivationCandidateReady,
  withCerudendActivationIncumbentStopped,
  withCerudendActivationSnapshot
} from './activation/cerudend-activation-transaction-transitions'
export {
  initCerudendHeldFenceTokenFile,
  CERUDEND_HELD_FENCE_TOKENS_FILE_NAME
} from './activation/cerudend-held-fence-tokens'
export { CERUDEND_SHUTDOWN_DEADLINE_MS } from '../cerudend/host-lifecycle/managed-stop/cerudend-stop-deadlines'
export { resolveCerudendSlotIdentity } from './activation/cerudend-recovery-slot'
export { rollBackUnchangedCerudendActivation } from './activation/cerudend-unchanged-state-rollback'
export { cerudendSnapshotDirName } from './host-state/cerudend-state-snapshot'
export { createLocalCerudendHostTransport } from './install/cerudend-local-host-transport'
export { readRemoteCerudendBuildHash } from './install/cerudend-remote-build-hash'
export { acquireProfileStateMaintenance } from '../persistence/profile-state/access/profile-state-access'
export { CERUDEND_INSTALL_MODEL } from './install/remote-install-model'
export { gcRemoteNodeRuntimeStore } from './install/remote-node-runtime-store-gc'
export {
  computeRemoteInstallDir,
  isRemoteInstallComplete
} from './install/remote-versioned-install'
export { getRemoteHostPlatform } from '../ssh/remote-host/ssh-remote-platform'
