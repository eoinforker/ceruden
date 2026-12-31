/** Release conversion setups stranded before staging by refused SSH forwarding. Stop any activated slot, unregister, then use undeployed-fence release; source rows remain intact for retry. */
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { removeManagedCerudendEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-cerudend-store'
import { findCerudendMigrationSourceCutoverForTarget } from '../../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import { releaseUndeployedMigrationFence } from '../../../ssh/migration-source/cerudend-migration-source-fence'
import { closeCerudendManagedTunnel } from '../../lifecycle/cerudend-managed-tunnel'
import type { SshTargetCerudendClaims } from '../../../ssh/targets/ssh-target-cerudend-claims'
import { withCerudendActivationLock } from '../../activation/cerudend-activation-lock'
import { withDeactivatedVersionCommitted } from '../../activation/cerudend-activation-record'
import {
  readCerudendActivationRecord,
  writeCerudendActivationRecord
} from '../../activation/cerudend-activation-record-store'
import { managedCerudendSlot } from '../../lifecycle/cerudend-managed-runtime-context'
import { resolveCerudendRemoteContext } from '../../install/cerudend-remote-context'
import { cerudendStopFreedTheHost } from '../../install/cerudend-remote-process-control'
import { cerudendSlotDir, stopCerudendSlot } from '../../activation/cerudend-recovery-slot'

import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../../ssh/targets/ssh-target-registry'
import { errorMessage } from '../../../../shared/errors/error-message'

export async function releaseUnreachableCerudendSetup(args: {
  userDataPath: string
  claims: SshTargetCerudendClaims
  targetId: string
  signal?: AbortSignal
}): Promise<void> {
  const cutover = findCerudendMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Staged/committed destinations require their own evidence before release.
  if (cutover?.phase !== 'source-fenced') {
    return
  }
  const environmentId = cutover.destinationEnvironmentId
  await closeCerudendManagedTunnel(environmentId).catch(() => undefined)
  await stopStrandedCerudend(args.targetId, args.signal).catch((error: unknown) => {
    console.warn(`[cerudend] Could not stop the unreachable setup's server: ${errorMessage(error)}`)
  })
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  // Unregister first so an interrupted release leaves a recoverable undeployed fence.
  if (await isRegistered(environmentId)) {
    await removeManagedCerudendEnvironment(args.userDataPath, environmentId)
  }
  await releaseUndeployedMigrationFence({
    userDataPath: args.userDataPath,
    claims: args.claims,
    targetId: args.targetId,
    isDestinationRegistered: isRegistered,
    signal: args.signal
  })
}

/** Clear active only after proven slot exit; daemon terminals may outlive it. */
async function stopStrandedCerudend(targetId: string, signal?: AbortSignal): Promise<void> {
  const target = getSshTargetRegistryStore()?.getTarget(targetId)
  const connectionManager = getSshConnectionManager()
  if (!target || !connectionManager) {
    return
  }
  const context = await resolveCerudendRemoteContext(
    target,
    await connectionManager.connect(target),
    signal
  )
  if (!context.activationRecord.active) {
    return
  }
  // Port is irrelevant because this recovery never launches a slot.
  const slot = managedCerudendSlot(context, 0, signal)
  await withCerudendActivationLock(
    slot,
    async () => {
      const record = await readCerudendActivationRecord(slot)
      if (!record.active) {
        return
      }
      const stopped = await stopCerudendSlot(slot, cerudendSlotDir(slot, record.active), false)
      if (cerudendStopFreedTheHost(stopped)) {
        await writeCerudendActivationRecord(slot, withDeactivatedVersionCommitted(record))
      }
    },
    () => undefined
  )
}
