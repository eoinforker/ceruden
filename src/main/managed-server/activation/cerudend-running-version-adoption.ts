/** Pair with an already-running foreign build before considering update; an unpaired first deploy cannot census its terminals. */
import { cerudendRecoveryRefusalError } from './cerudend-launch-blocked'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudendManagedDeferral } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { cerudendActivationFenceRefusal } from './cerudend-activation-fence-hold'
import {
  CerudendActiveReadinessError,
  probeActiveCerudendReadiness
} from './cerudend-active-readiness'
import type { CerudendActivationRecord } from './cerudend-activation-record'
import { readCerudendActivationRecord } from './cerudend-activation-record-store'
import { wakeStoppedManagedCerudend } from '../lifecycle/cerudend-managed-wake'
import { refreshManagedCerudendSshAuthSock } from '../install/cerudend-ssh-auth-sock'
import { resolveCerudendSlotIdentity, type CerudendSlotOptions } from './cerudend-recovery-slot'

export type CerudendRunningAdoption = {
  version: string
  readiness: ServeReadiness
  /** Reads the adopted slot's readiness again, e.g. after it rebinds its port. */
  reprobe: () => Promise<ServeReadiness>
}

/** No foreign activation returns null for normal deploy. A held peer fence defers: deploying without pairing would only fail census (#28833). */
export async function adoptRunningCerudendVersion(
  slot: CerudendSlotOptions,
  record: CerudendActivationRecord,
  localVersion: string,
  retryClearedFence = true
): Promise<CerudendRunningAdoption | CerudendManagedDeferral | null> {
  if (!record.active || record.active === localVersion) {
    return null
  }
  // Wake only on proven server exit; idle stops leave daemon terminals alive.
  const wake = await wakeStoppedManagedCerudend(slot)
  switch (wake.outcome) {
    // Another desktop stopped it meanwhile; the deploy's own gates decide.
    case 'not-activated':
      return null
    case 'fenced': {
      // E.g. another desktop starting it after a reboot; a later connect pairs with it.
      const { cleared, ...refusal } = await cerudendActivationFenceRefusal(slot, 'server start')
      if (cleared && retryClearedFence) {
        return adoptRunningCerudendVersion(slot, record, localVersion, false)
      }
      return { outcome: 'deferred', candidateVersion: localVersion, ...refusal, forceable: false }
    }
    case 'unverifiable':
      throw new CerudendActiveReadinessError(
        'unverifiable',
        `Ceruden ${record.active} runs this host's server, but its process state is unverifiable, ` +
          'so it was left as it is. Try connecting again.'
      )
    case 'recovery-refused':
      throw cerudendRecoveryRefusalError(wake)
    case 'serving':
      await refreshManagedCerudendSshAuthSock({
        connection: slot.conn,
        host: slot.host,
        userDataDir: slot.userDataDir,
        signal: slot.signal
      })
      break
    case 'started':
      break
  }
  // Re-read activation because wake follows peer changes to the current record.
  const active = (await readCerudendActivationRecord(slot)).active
  if (!active || active === localVersion) {
    return null
  }
  const identity = await resolveCerudendSlotIdentity(slot, active)
  const reprobe = () =>
    probeActiveCerudendReadiness(
      { ...slot, remoteInstallDir: identity.remoteDir },
      { buildHash: identity.buildHash, fullVersion: identity.version }
    )
  return { version: active, readiness: await reprobe(), reprobe }
}
