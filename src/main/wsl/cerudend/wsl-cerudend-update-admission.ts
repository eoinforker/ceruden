/** Reuse SSH update admission: keep newer, rolled-back or launch-rejected incumbents serving; fenced activation replans before committing. */
import {
  CERUDEND_HOST_NEWER_DEFERRAL_CODE,
  CERUDEND_UPDATE_WSL_MOVE_RUNNING_CODE,
  type WslHostDeferredUpdate,
  type WslHostPastLiveTerminals
} from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { refuseCerudendHostDowngrade } from '../../managed-server/activation/cerudend-host-version-admission'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record'
import { readCerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record-store'
import { readCerudendActivationTransaction } from '../../managed-server/activation/cerudend-activation-transaction-store'
import { isWaitingCerudendUpdateDeferral } from '../../managed-server/lifecycle/cerudend-managed-auto-update'
import {
  managedCerudendUpdateForce,
  cerudendUpdateSkipRefusal,
  planCerudendUpdateForIntent,
  type ManagedCerudendAutoUpdatePlan,
  type CerudendUpdateIntent
} from '../../managed-server/lifecycle/cerudend-managed-update-decision'
import {
  cerudendUpdateFailureThisLaunch,
  recordCerudendUpdateFailedThisLaunch,
  type CerudendUpdateFailure,
  type CerudendUpdateFailureHost
} from '../../managed-server/lifecycle/cerudend-managed-update-failure-memory'
import { CERUDEND_ACTIVATION_POLICY_REFUSED_CODE } from '../../managed-server/activation/cerudend-installed-activation'
import {
  cerudendSlotDir,
  slotProvenStopped,
  type CerudendSlotOptions
} from '../../managed-server/activation/cerudend-recovery-slot'
import { adoptRunningCerudendVersion } from '../../managed-server/activation/cerudend-running-version-adoption'
import type { WslCerudendLaunch } from './wsl-cerudend-launch-contract'
import type { CerudendUpdateForce } from '../../managed-server/activation/cerudend-update-plan'
import {
  isForceableCerudendDeferral,
  managedCerudendDeployPolicy
} from '../../managed-server/lifecycle/cerudend-managed-runtime-context'
import type { CerudendTerminalCensus } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'

type WslCerudendReadyLaunch = Extract<WslCerudendLaunch, { outcome: 'ready' }>

export type WslCerudendUpdateAdmission =
  | {
      action: 'serve'
      version: string
      readiness: ServeReadiness
      deferredUpdate: WslHostDeferredUpdate | null
    }
  /** Another run holds the host fence; a later connect adopts or deploys. */
  | { action: 'defer'; deferredUpdate: WslHostDeferredUpdate }
  /** Deploy this app's build on this record. */
  | { action: 'deploy'; record: CerudendActivationRecord }

export async function admitWslCerudendUpdate(args: {
  slot: CerudendSlotOptions
  record: CerudendActivationRecord
  candidateVersion: string
  appVersion: string
  host: CerudendUpdateFailureHost
  intent: CerudendUpdateIntent
  /** A project move to this distro runs here: a redeploy would cut it off, even when forced. */
  moveRunning?: boolean
}): Promise<WslCerudendUpdateAdmission> {
  const { record, candidateVersion, appVersion } = args
  const incumbent = record.active
  if (!incumbent) {
    return { action: 'deploy', record }
  }
  const failure = cerudendUpdateFailureThisLaunch(args.host)
  const plan = planCerudendUpdateForIntent(args.intent, {
    record,
    candidateVersion,
    appVersion,
    failedBefore: failure !== null
  })
  const heldForMove = args.moveRunning === true && plan.action === 'update'
  if (!heldForMove && (plan.action !== 'skip' || plan.reason === 'current')) {
    return { action: 'deploy', record }
  }
  const adopted = await adoptRunningCerudendVersion(args.slot, record, candidateVersion).catch(
    async (error: unknown) => {
      // An incumbent proven dead and unable to start has nothing to keep serving; deploy re-plans (#52171).
      const dir = (version: string): string => cerudendSlotDir(args.slot, version)
      const stopped = await slotProvenStopped(args.slot, dir(incumbent), [
        dir(candidateVersion)
      ]).catch(() => false)
      if (!stopped) {
        throw error
      }
      return null
    }
  )
  if (!adopted) {
    // Nothing active any more: deploy on the record the wake read; its fenced admission re-plans.
    return { action: 'deploy', record: await readCerudendActivationRecord(args.slot) }
  }
  if ('outcome' in adopted) {
    const { candidateVersion: version, code, reason, forceable } = adopted
    return {
      action: 'defer',
      deferredUpdate: { candidateVersion: version, code, reason, forceable: forceable === true }
    }
  }
  return {
    action: 'serve',
    version: adopted.version,
    readiness: adopted.readiness,
    deferredUpdate:
      adopted.version === candidateVersion
        ? null
        : heldForMove
          ? {
              candidateVersion,
              code: CERUDEND_UPDATE_WSL_MOVE_RUNNING_CODE,
              reason:
                'A project is moving to this WSL host; its server updates once the move finishes.',
              forceable: false
            }
          : skippedUpdateHint(plan, failure, record, candidateVersion, appVersion)
  }
}

/** The launch an admission ends in, or the record to deploy on. */
export async function admitWslCerudendLaunch(
  args: Parameters<typeof admitWslCerudendUpdate>[0],
  distro: string,
  readyLaunch: (serving: {
    fullVersion: string
    readiness: ServeReadiness
  }) => Promise<WslCerudendReadyLaunch>
): Promise<WslCerudendLaunch | CerudendActivationRecord> {
  const admission = await admitWslCerudendUpdate(args)
  if (admission.action === 'deploy') {
    return admission.record
  }
  if (admission.action === 'defer') {
    return { outcome: 'deferred', distro, ...admission.deferredUpdate }
  }
  const ready = await readyLaunch({
    fullVersion: admission.version,
    readiness: admission.readiness
  })
  return admission.deferredUpdate ? { ...ready, deferredUpdate: admission.deferredUpdate } : ready
}

/** Offer Update/Force for retriable host deferrals; newer hosts get no hint because Update cannot change that refusal. */
function skippedUpdateHint(
  plan: ManagedCerudendAutoUpdatePlan,
  failure: CerudendUpdateFailure | null,
  record: CerudendActivationRecord,
  candidateVersion: string,
  appVersion: string
): WslHostDeferredUpdate | null {
  if (plan.action !== 'skip') {
    return null
  }
  if (plan.reason === 'failed-before' && failure) {
    return { candidateVersion, ...failure, forceable: true }
  }
  const refusal =
    plan.reason === 'rolled-back'
      ? cerudendUpdateSkipRefusal(plan, record, candidateVersion, appVersion)
      : null
  return refusal
    ? {
        candidateVersion,
        code: CERUDEND_ACTIVATION_POLICY_REFUSED_CODE,
        reason: refusal,
        forceable: true
      }
    : null
}

/** Do not retry rejected/thrown incumbent updates this launch, matching SSH. Waits/policy refusals never attempted activation and record no failure. */
export function recordWslCerudendUpdateFailure(
  host: CerudendUpdateFailureHost,
  incumbentVersion: string | null,
  failure: CerudendUpdateFailure | null
): void {
  if (incumbentVersion && failure) {
    recordCerudendUpdateFailedThisLaunch(host, failure)
  }
}

export function wslCerudendDeferralFailure(deployed: {
  code: string
  reason: string
}): CerudendUpdateFailure | null {
  return isWaitingCerudendUpdateDeferral(deployed.code) ||
    deployed.code === CERUDEND_ACTIVATION_POLICY_REFUSED_CODE
    ? null
    : { code: deployed.code, reason: deployed.reason }
}

/** A policy refusal over a host a newer Ceruden runs gets its own code: an Update cannot pass it. */
export async function wslCerudendDeferralCode(
  slot: CerudendSlotOptions,
  deployed: { code: string; fullVersion: string },
  appVersion: string
): Promise<string> {
  if (deployed.code !== CERUDEND_ACTIVATION_POLICY_REFUSED_CODE) {
    return deployed.code
  }
  const record = await readCerudendActivationRecord(slot).catch(() => null)
  return record && refuseCerudendHostDowngrade(record, deployed.fullVersion, appVersion)
    ? CERUDEND_HOST_NEWER_DEFERRAL_CODE
    : deployed.code
}

/** The record only once the incumbent is back and no journal awaits recovery; else null. */
export async function readRestoredWslCerudendRecord(
  slot: CerudendSlotOptions,
  incumbent: string
): Promise<CerudendActivationRecord | null> {
  // Unreadable transaction state proves no restoration; preserve the rejection.
  if (await readCerudendActivationTransaction(slot).catch(() => true)) {
    return null
  }
  const record = await readCerudendActivationRecord(slot).catch(() => null)
  return record?.active === incumbent ? record : null
}

/**
 * Passing live terminals stays an Update (its admission keeps refusing a newer Ceruden's host) and
 * passes only a counted census; only a confirmed Update anyway passes an uncounted one, and plain
 * Force defers that back to the confirm.
 */
export function wslCerudendDeployForce(
  intent: CerudendUpdateIntent,
  pastLiveTerminals: WslHostPastLiveTerminals | undefined
): CerudendUpdateForce | undefined {
  if (pastLiveTerminals) {
    return managedCerudendUpdateForce({ pastLiveTerminals })
  }
  return intent === 'force' ? 'live-terminals' : undefined
}

/** SSH's deploy policy for this intent, with the force passing live terminals implies. */
export function wslCerudendDeployPolicy(
  ...[context, appVersion, intent, pastLiveTerminals]: Parameters<
    typeof managedCerudendDeployPolicy
  >
): ReturnType<typeof managedCerudendDeployPolicy> & { force: CerudendUpdateForce | undefined } {
  return {
    ...managedCerudendDeployPolicy(context, appVersion, intent, pastLiveTerminals),
    force: wslCerudendDeployForce(intent, pastLiveTerminals)
  }
}

/** A deferred deploy as the host row shows it, with whether its census counted no chats. */
export async function wslCerudendDeferredUpdate(
  slot: CerudendSlotOptions,
  deployed: { code: string; reason: string; fullVersion: string; forceable?: true },
  appVersion: string,
  incumbent: { version: string | null; census: CerudendTerminalCensus | undefined }
): Promise<WslHostDeferredUpdate> {
  return {
    candidateVersion: deployed.fullVersion,
    code: await wslCerudendDeferralCode(slot, deployed, appVersion),
    reason: deployed.reason,
    incumbentVersion: incumbent.version,
    forceable:
      isForceableCerudendDeferral(deployed) ||
      deployed.code === CERUDEND_ACTIVATION_POLICY_REFUSED_CODE,
    // Only a counted zero lets passing live terminals proceed; older servers report no chat count.
    ...(incumbent.census?.chatSessions === 0 ? { countedNoChats: true as const } : {}),
    ...(incumbent.census?.incumbentStopped ? { incumbentStopped: true as const } : {})
  }
}
