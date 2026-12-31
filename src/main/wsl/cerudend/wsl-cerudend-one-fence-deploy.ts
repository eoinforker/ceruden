/**
 * A same-version WSL connect takes one activation fence instead of two: the deploy confirms the
 * slot is installed and skips its own fence, then the wake's fence re-reads the record and starts
 * the slot if it stopped. A fence the snapshot saw held, another version active by then, or a busy
 * fence all run the full deploy and wake, as before.
 */
import { cerudendRecoveryRefusalError } from '../../managed-server/activation/cerudend-launch-blocked'
import type { CerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record'
import { wakeExpectedCerudendUnderOneFence } from '../../managed-server/lifecycle/cerudend-managed-wake'
import type {
  CerudendDeployOptions,
  CerudendDeployResult
} from '../../managed-server/install/cerudend-remote-deploy'
import type { CerudendSlotOptions } from '../../managed-server/activation/cerudend-recovery-slot'

type DeployExtra = Pick<CerudendDeployOptions, 'preRead' | 'sameVersionFencedByCaller'>

export async function deployWslCerudendWithOneFence(
  slot: CerudendSlotOptions,
  deploy: (extra: DeployExtra) => Promise<CerudendDeployResult>,
  hinted: { preRead?: { record: CerudendActivationRecord; fenceOpen: boolean } }
): Promise<{ deployed: CerudendDeployResult; woken: boolean }> {
  if (!hinted.preRead?.fenceOpen) {
    return { deployed: await deploy(hinted), woken: false }
  }
  const first = await deploy({ ...hinted, sameVersionFencedByCaller: true })
  if (first.outcome !== 'already-active') {
    return { deployed: first, woken: false }
  }
  const wake = await wakeExpectedCerudendUnderOneFence(slot, first.fullVersion)
  if (wake.outcome === 'replan' || wake.outcome === 'fenced') {
    // The host moved since the snapshot, so this deploy takes no hints.
    return { deployed: await deploy({}), woken: false }
  }
  if (wake.outcome === 'recovery-refused') {
    throw cerudendRecoveryRefusalError(wake)
  }
  return { deployed: first, woken: true }
}
