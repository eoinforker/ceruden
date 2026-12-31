/** A slot this connect uploaded whose candidate then failed its start check is deleted, so the next connect re-uploads it instead of relaunching the same broken bytes. */
import { readCerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record-store'
import { cerudendGcPinnedDirNames } from '../../managed-server/activation/cerudend-activation-record'
import {
  probeCerudendSlotReadiness,
  provenLiveDaemonVersion
} from '../../managed-server/lifecycle/cerudend-managed-version-gc'
import { withCerudendActivationLock } from '../../managed-server/activation/cerudend-activation-lock'
import { removeRemoteInstallVersionDir } from '../../managed-server/install/remote-install-gc'
import {
  CERUDEND_INSTALL_MODEL,
  remoteInstallDirName
} from '../../managed-server/install/remote-install-model'
import { readCerudendGcTransactionPins } from '../../managed-server/activation/cerudend-gc-transaction-pins'
import {
  cerudendSlotDir,
  type CerudendSlotOptions
} from '../../managed-server/activation/cerudend-recovery-slot'
import type { CerudendDeployResult } from '../../managed-server/install/cerudend-remote-deploy'
import { isWslCerudendSlotInUse } from './wsl-cerudend-slot-process-probe'

export async function removeFailedFreshWslCerudendInstall(
  slot: CerudendSlotOptions,
  deployed: CerudendDeployResult
): Promise<void> {
  if (
    deployed.outcome !== 'installed-not-activated' ||
    !deployed.startCheckFailed ||
    !deployed.freshlyInstalled
  ) {
    return
  }
  const version = deployed.fullVersion
  try {
    // Under the activation fence, so no activator can preflight or launch this slot meanwhile.
    const outcome = await withCerudendActivationLock(
      slot,
      async () => {
        if (!(await mayRemove(slot, version))) {
          return 'pinned'
        }
        const removed = await removeRemoteInstallVersionDir(
          slot.conn,
          CERUDEND_INSTALL_MODEL,
          cerudendSlotDir(slot, version),
          slot.host,
          { isDirLive: (dir) => isWslCerudendSlotInUse(slot, dir) }
        )
        return removed ? 'removed' : 'in-use'
      },
      () => 'fenced'
    )
    console.warn(
      outcome === 'removed'
        ? `[wsl-cerudend] Removed cerudend ${version}, which failed its start check after install.`
        : `[wsl-cerudend] Kept failed cerudend ${version} (${outcome}): it may still be in use.`
    )
  } catch (error) {
    // The connect already failed; a cleanup error must not replace its reason.
    console.warn(`[wsl-cerudend] Could not remove failed cerudend ${version}:`, error)
  }
}

/** The GC's pins: active, rollback target, the active daemon's build and any journaled slot. */
async function mayRemove(slot: CerudendSlotOptions, version: string): Promise<boolean> {
  const dirName = remoteInstallDirName(CERUDEND_INSTALL_MODEL, version)
  const record = await readCerudendActivationRecord(slot)
  // Nothing active serves terminals; a daemon the rejected candidate left here is caught by the process probe.
  const liveDaemonVersion = record.active
    ? provenLiveDaemonVersion(await probeCerudendSlotReadiness(slot, record.active))
    : null
  if (liveDaemonVersion === undefined) {
    return false
  }
  if (cerudendGcPinnedDirNames(record, liveDaemonVersion).includes(dirName)) {
    return false
  }
  const transaction = await readCerudendGcTransactionPins(slot, { callerHoldsFence: true })
  return transaction.state === 'pinned' && !transaction.dirNames.includes(dirName)
}
