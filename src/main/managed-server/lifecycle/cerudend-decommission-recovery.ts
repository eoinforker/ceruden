import { writeCerudendActivationRecord } from '../activation/cerudend-activation-record-store'
import type { CerudendActivationRecoveryResult } from '../activation/cerudend-activation-recovery'
import type { CerudendDecommissionRecoveryPlan } from './cerudend-decommission-transaction'
import {
  recoverFencedCerudendStop,
  settleCerudendDecommissionStop
} from './cerudend-decommission-stop'
import {
  cerudendLivenessProbeCommand,
  cerudendLivenessProvenExited,
  parseCerudendLiveness
} from '../install/cerudend-remote-launch'
import { execCerudendRemote } from '../install/cerudend-remote-runtime-control'
import {
  ensureCerudendSlotServing,
  cerudendSlotDir,
  resolveCerudendSlotIdentity,
  type CerudendSlotOptions
} from '../activation/cerudend-recovery-slot'

/** Only proven exit clears an interrupted decommission journal. */
export async function reconcileCerudendDecommission(
  options: CerudendSlotOptions,
  plan: CerudendDecommissionRecoveryPlan
): Promise<CerudendActivationRecoveryResult> {
  if (plan.action === 'keep-serving') {
    const identity = await resolveCerudendSlotIdentity(options, plan.version)
    return {
      outcome: 'recovered',
      resolution: 'restored-incumbent',
      activeVersion: plan.version,
      readiness: await ensureCerudendSlotServing(options, identity)
    }
  }
  if (plan.action === 'resume-stop') {
    const settlement = await (plan.request.schemaVersion === 2
      ? recoverFencedCerudendStop(options, plan.request)
      : settleCerudendDecommissionStop(options, plan.request))
    if (settlement.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: settlement.verdict,
        code: 'cerudend_recovery_decommission_unsettled',
        reason: settlement.reason
      }
    }
    if (settlement.state === 'withdrawn') {
      return reconcileCerudendDecommission(options, {
        action: 'keep-serving',
        version: plan.request.version
      })
    }
    return reconcileCerudendDecommission(options, {
      action: 'confirm-decommissioned',
      version: plan.request.version,
      record: plan.record
    })
  }
  // Live or unanswered slots retain the fence; only proven exit permits commit.
  const liveness = parseCerudendLiveness(
    await execCerudendRemote(
      options,
      cerudendLivenessProbeCommand(options.host, cerudendSlotDir(options, plan.version))
    )
  )
  if (!cerudendLivenessProvenExited(liveness)) {
    return {
      outcome: 'refused',
      verdict: liveness === 'LIVE' ? 'live' : 'unverifiable',
      code: 'cerudend_recovery_decommissioned_slot_not_exited',
      reason: `cerudend ${plan.version} is recorded as stopped but is ${liveness.toLowerCase()}.`
    }
  }
  if (plan.record) {
    await writeCerudendActivationRecord(options, plan.record)
  }
  return { outcome: 'recovered', resolution: 'committed', activeVersion: null, readiness: null }
}
