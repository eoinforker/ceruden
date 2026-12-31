import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  CerudendManagedDeployResult,
  CerudendManagedPastLiveTerminals
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'

import { materializeCerudendArtifact } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import { wakeAlreadyActiveCerudend } from './cerudend-already-active-wake'
import {
  clearManagedCerudendUpdateDeferral,
  recordManagedCerudendUpdateDeferral
} from './cerudend-managed-update-deferrals'

import {
  isForceableCerudendDeferral,
  managedCerudendSlot,
  probeManagedCerudendReadiness,
  resolveLinkedCerudendContext
} from './cerudend-managed-runtime-context'

import type { requireManagedCerudendEnvironment } from './cerudend-managed-runtime-context'

import type { CerudendRemoteContext } from '../install/cerudend-remote-context'
import { deployCerudend } from '../install/cerudend-remote-deploy'
import type { CerudendDeployOptions } from '../install/cerudend-remote-deploy'
import type { CerudendUpdateForce } from '../activation/cerudend-update-plan'
import { CERUDEND_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/cerudend-installed-activation'
import {
  pruneManagedCerudendVersions,
  pruneSupersededCerudendCandidates
} from './cerudend-managed-version-gc'

import { clearCerudendUpdateFailedThisLaunch } from './cerudend-managed-update-failure-memory'
import {
  admitConfirmedIncumbent,
  admitCerudendRecordForIntent,
  managedCerudendUpdateForce
} from './cerudend-managed-update-decision'
import { collectManagedTerminalCensus } from './cerudend-terminal-census-client'
import { updateTerminalCounts } from '../activation/cerudend-fenced-stop'
import { refreshMaintainedCerudendPairing } from './cerudend-maintenance-pairing-refresh'
import type { LifecycleArgs } from './cerudend-managed-lifecycle'
import {
  withManagedCerudendLifecycle,
  followLaunchedServerPort
} from './cerudend-managed-lifecycle'

export async function updateManagedCerudendEnvironment(
  userDataPath: string,
  args: LifecycleArgs & {
    force?: boolean
    pastLiveTerminals?: CerudendManagedPastLiveTerminals
    endInProcessTerminals?: boolean
  }
): Promise<CerudendManagedDeployResult> {
  const { pastLiveTerminals } = args
  // Update anyway keeps Update's version admission even if a caller also passed force.
  const intent = args.force && !pastLiveTerminals ? 'force' : 'update'
  return await withManagedCerudendLifecycle(userDataPath, args.selector, async (managed) => {
    const admitIntent = admitCerudendRecordForIntent(intent, getAppEnvironment().getVersion())
    // Checked under the host fence: another desktop may have activated a build since the confirm.
    const admitRecord: NonNullable<CerudendDeployOptions['admitRecord']> = pastLiveTerminals
      ? admitConfirmedIncumbent(admitIntent, pastLiveTerminals.incumbentVersion)
      : admitIntent
    // A confirmed uncounted census needs full force, which still requires proof no daemon is running.
    const force = managedCerudendUpdateForce(args)
    const result = await runManagedCerudendUpdate(
      userDataPath,
      managed,
      await resolveLinkedCerudendContext(managed.environment, managed.deployment, args.signal),
      { signal: args.signal, force, admitRecord }
    )
    // A completed manual update clears automatic failure suppression; deferred attempts do not.
    if (result.outcome !== 'deferred') {
      clearCerudendUpdateFailedThisLaunch({ kind: 'ssh', id: managed.deployment.sshTargetId })
    }
    return result
  })
}

export async function runManagedCerudendUpdate(
  userDataPath: string,
  { environment, deployment }: Awaited<ReturnType<typeof requireManagedCerudendEnvironment>>,
  context: CerudendRemoteContext,
  args: {
    force?: CerudendUpdateForce
    signal?: AbortSignal
    localCerudendDir?: string
    admitRecord?: CerudendDeployOptions['admitRecord']
  }
): Promise<CerudendManagedDeployResult> {
  const { signal } = args
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this update.
  const hold = await holdWslForSshUpgrade(context, signal)
  try {
    signal?.throwIfAborted()
    const { countFirst, ...recount } = updateTerminalCounts((options) =>
      collectManagedTerminalCensus(
        userDataPath,
        environment,
        context.activationRecord,
        undefined,
        options
      )
    )
    const census = await countFirst()
    const localCerudendDir =
      args.localCerudendDir ?? (await materializeCerudendArtifact(context.serverTarget, { signal }))
    const slot = managedCerudendSlot(context, deployment.remotePort, signal)
    const result = await deployCerudend({
      ...slot,
      localCerudendDir,
      target: context.serverTarget,
      census,
      ...recount,
      censusRecord: context.activationRecord,
      force: args.force,
      appVersion: getAppEnvironment().getVersion(),
      ...(args.admitRecord ? { admitRecord: args.admitRecord } : {})
    })
    if (result.outcome === 'installed-not-activated') {
      const deferral = {
        outcome: 'deferred' as const,
        candidateVersion: result.fullVersion,
        code: result.code,
        reason: result.reason,
        ...(result.liveTerminals !== undefined ? { liveTerminals: result.liveTerminals } : {}),
        // Force may override policy deferrals, including a newer host build.
        forceable:
          isForceableCerudendDeferral(result) ||
          result.code === CERUDEND_ACTIVATION_POLICY_REFUSED_CODE
      }
      // Policy refusal is final for this host, not a transient update to retry.
      if (result.code !== CERUDEND_ACTIVATION_POLICY_REFUSED_CODE) {
        recordManagedCerudendUpdateDeferral(environment.id, deferral, context.activationRecord)
      }
      await pruneSupersededCerudendCandidates(slot, context.serverTarget, result.fullVersion)
      return deferral
    }
    clearManagedCerudendUpdateDeferral(environment.id)
    const alreadyActive = result.outcome === 'already-active'
    const managed = { environmentId: environment.id, hostLabel: context.target.label }
    const started = alreadyActive && (await wakeAlreadyActiveCerudend(slot, managed))
    const readiness = await probeManagedCerudendReadiness(
      context,
      localCerudendDir,
      result.fullVersion,
      signal
    )
    await pruneManagedCerudendVersions({
      slot,
      serverTarget: context.serverTarget,
      activeVersion: result.fullVersion,
      readiness
    })
    const updated = await refreshMaintainedCerudendPairing(userDataPath, environment.id, readiness)
    if (started || result.outcome !== 'already-active') {
      await followLaunchedServerPort(userDataPath, environment.id)
    }
    return {
      outcome: result.outcome === 'already-active' ? 'already-current' : 'updated',
      environment: redactRuntimeEnvironment(updated),
      activeVersion: result.fullVersion
    }
  } finally {
    hold?.release()
  }
}
