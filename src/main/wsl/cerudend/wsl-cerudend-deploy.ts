import {
  endCerudendLaunchBlockStreaksOn,
  cerudendRecoveryRefusalError
} from '../../managed-server/activation/cerudend-launch-blocked'
import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { WslCerudendLaunch, WslCerudendDeployOptions } from './wsl-cerudend-launch-contract'
/** D1/D2b/D8 reuse SSH installation, activation journals/fences and admission over wsl.exe. C5 pairs through the reported loopback port. */
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { CERUDEND_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type { ServeReadiness } from '../../server/serve-readiness'
import { recoverInterruptedCerudendActivation } from '../../managed-server/activation/cerudend-activation-recovery'
import { readCerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record-store'
import { materializeCerudendArtifact } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'
import { cerudendBoundPort } from '../../managed-server/lifecycle/cerudend-managed-bound-port'
import { managedCerudendSlot } from '../../managed-server/lifecycle/cerudend-managed-runtime-context'
import { isWaitingCerudendUpdateDeferral } from '../../managed-server/lifecycle/cerudend-managed-auto-update'
import { clearCerudendUpdateFailedThisLaunch } from '../../managed-server/lifecycle/cerudend-managed-update-failure-memory'
import type { CerudendUpdateIntent } from '../../managed-server/lifecycle/cerudend-managed-update-decision'
import type { CerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record'
import { errorMessage } from '../../../shared/errors/error-message'
import { pruneWslCerudendVersionsUntilClean } from './wsl-cerudend-version-gc-memo'
import { pruneSupersededCerudendCandidates } from '../../managed-server/lifecycle/cerudend-managed-version-gc'
import { wakeAlreadyActiveCerudend } from '../../managed-server/lifecycle/cerudend-already-active-wake'
import { CerudendActiveReadinessError } from '../../managed-server/activation/cerudend-active-readiness'
import { WslDistroNotRunningError } from './wsl-cerudend-connection-errors'
import { refuseUninstalled } from './wsl-cerudend-install-refusal'
import {
  deployCerudend,
  type CerudendDeployOptions
} from '../../managed-server/install/cerudend-remote-deploy'
import { isWslMoveUnderwayOnHost } from '../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves'
import { readLocalFullVersion } from '../../managed-server/install/remote-versioned-install'
import { createWslDistroHolder } from '../discovery/wsl-distro-holder'

import {
  defaultWslCerudendEnvironmentId,
  wslCerudendHostTarget
} from './wsl-cerudend-environment-id'
import { readWslDistroRegistryIdShared } from '../discovery/wsl-distro-registry-id'
import type { WslCerudendHostTarget } from './wsl-cerudend-host-target'
import { createWslCerudendHostTransport } from './wsl-cerudend-host-transport'
import { holdWslDistroWithContext } from './wsl-cerudend-held-context'
import { deployWslCerudendWithOneFence } from './wsl-cerudend-one-fence-deploy'
import { removeFailedFreshWslCerudendInstall } from './wsl-cerudend-failed-install-removal'
import {
  probeWslActiveCerudend,
  readWslCerudendPid,
  type WslCerudendLaunchMode
} from './wsl-cerudend-active-probe'
import { relaunchAsWslHost } from './wsl-cerudend-host-relaunch'
import { wslCerudendConnectStateHints } from './wsl-cerudend-connect-state-snapshot'
import { readWslCerudendIncumbent, type WslCerudendIncumbent } from './wsl-cerudend-incumbent'
import { adoptUnrecordedWslCerudend } from './wsl-cerudend-instance-adoption'
import {
  admitWslCerudendLaunch,
  readRestoredWslCerudendRecord,
  recordWslCerudendUpdateFailure,
  wslCerudendDeferredUpdate,
  wslCerudendDeferralFailure,
  wslCerudendDeployPolicy
} from './wsl-cerudend-update-admission'
import { withOwnBuildLaunchEnv } from './wsl-cerudend-own-build-launch-env'
import { WSL_NODE_RUNTIME_DOWNLOAD_BUDGET } from '../execution/wsl-node-runtime-download-budget'

/** Until the persisted deployment record (C7) assigns one, the environment is keyed per distro. */
export { defaultWslCerudendEnvironmentId }
const userDataPath = (): string => getAppEnvironment().getPath('userData')

export async function deployAndLaunchWslCerudend(
  distro: string,
  options: WslCerudendDeployOptions = {}
): Promise<WslCerudendLaunch> {
  const name = distro.trim()
  if (!name) {
    throw new Error('A WSL distro name is required')
  }
  const target = wslCerudendHostTarget(name, options)
  const conn = options.createTransport?.(target) ?? createWslCerudendHostTransport({ target })
  try {
    return await launchOverTransport(name, target, conn, options)
  } finally {
    conn.dispose?.()
  }
}

async function launchOverTransport(
  name: string,
  target: WslCerudendHostTarget,
  transport: CerudendHostTransport,
  options: WslCerudendDeployOptions
): Promise<WslCerudendLaunch> {
  const { signal } = options
  let ownBuildVersion: string | null = null
  // Set by the serving probe; readyLaunch reads the pid itself for any other version.
  let probed: { fullVersion: string; pid: number | null } | null = null
  const conn = withOwnBuildLaunchEnv(transport, () => ownBuildVersion)
  // Acquire a holder before launch or WSL can idle-stop cerudend's distro.
  const holder = options.holder ?? createWslDistroHolder({ userDataPath: userDataPath() })
  // Read GUID alongside deploy; failure leaves the record without one.
  const distroId = (options.readRegistryId ?? readWslDistroRegistryIdShared)(name).catch(() => null)
  // No starting-distro stage: the Add boots a cold distro and says so before this; holding one never boots it.
  const first = await holdWslDistroWithContext(name, target, conn, holder, options)
  const { connectState, launchIdentity } = first
  let context = first.context
  const hints = wslCerudendConnectStateHints(connectState, context.activationRecord)
  const slot = managedCerudendSlot(context, CERUDEND_MANAGED_REMOTE_PORT, signal)
  const recovery = await recoverInterruptedCerudendActivation(slot, connectState ?? undefined)
  if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
    // A guard refusal keeps its verdict, so a lasting one ends the retry ladder.
    throw cerudendRecoveryRefusalError(recovery)
  }
  if (recovery.outcome === 'recovered') {
    context = { ...context, activationRecord: await readCerudendActivationRecord(slot) }
  }
  // Adopt unrecorded cerudend before deploy/wake or its instance lock blocks launch.
  const adoption = await adoptUnrecordedWslCerudend(
    slot,
    context.activationRecord,
    undefined,
    hints.instanceLock(context.activationRecord)
  )
  if (adoption.outcome === 'adopted') {
    context = { ...context, activationRecord: adoption.record }
  }
  await refuseUninstalled(name, options, holder, launchIdentity, context)
  options.onStage?.('installing-server')
  const localCerudendDir = await materializeCerudendArtifact(context.serverTarget, {
    signal,
    trustVerificationRecord: true,
    ...(options.templateDir ? { templateDir: options.templateDir } : {})
  })
  const appVersion = getAppEnvironment().getVersion()
  const candidateVersion = readLocalFullVersion(localCerudendDir)
  ownBuildVersion = candidateVersion
  const failureHost = { kind: 'wsl', id: target.id } as const
  const intent = options.intent ?? 'connect'
  const admit = (record: CerudendActivationRecord, admitIntent: CerudendUpdateIntent) =>
    admitWslCerudendLaunch(
      {
        slot,
        record,
        candidateVersion,
        appVersion,
        host: failureHost,
        intent: admitIntent,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name)
      },
      name,
      readyLaunch
    )
  const admitted = await admit(context.activationRecord, intent)
  if ('outcome' in admitted) {
    return admitted
  }
  context = { ...context, activationRecord: admitted }
  const incumbentVersion = context.activationRecord.active
  // Only version changes need incumbent census; same-version connects deploy as no-ops.
  const incumbent: WslCerudendIncumbent | null =
    incumbentVersion && incumbentVersion !== candidateVersion
      ? await (options.readIncumbent ?? readWslCerudendIncumbent)({
          context,
          slot,
          paired: options.pairedOffer ?? null,
          candidateVersion
        })
      : null
  const deployOnce = (extra: Partial<CerudendDeployOptions>) =>
    deployCerudend({
      ...slot,
      conn,
      localCerudendDir,
      target: context.serverTarget,
      ...wslCerudendDeployPolicy(context, appVersion, intent, options.pastLiveTerminals),
      ...(incumbent
        ? {
            census: incumbent.census,
            recountCensus: incumbent.recount,
            releaseIncumbentAdmission: incumbent.releaseAdmission
          }
        : {}),
      appVersion,
      recordedNodeRuntimeProbe: true,
      localWslHost: true,
      nodeRuntimeDownload: WSL_NODE_RUNTIME_DOWNLOAD_BUDGET,
      onInstallLockWait: options.onInstallLockWait,
      ...extra
    }).catch((error: unknown) => {
      if (!signal?.aborted) {
        recordWslCerudendUpdateFailure(failureHost, incumbentVersion, {
          code: 'cerudend_update_failed',
          reason: errorMessage(error)
        })
      }
      throw error
    })
  const { deployed, woken } = await deployWslCerudendWithOneFence(
    slot,
    deployOnce,
    hints.deployPreRead(context.activationRecord)
  )
  if (deployed.outcome === 'installed-not-activated') {
    await removeFailedFreshWslCerudendInstall(slot, deployed)
    const failure = wslCerudendDeferralFailure(deployed)
    recordWslCerudendUpdateFailure(failureHost, incumbentVersion, failure)
    const restored =
      incumbentVersion && failure
        ? await readRestoredWslCerudendRecord(slot, incumbentVersion)
        : null
    if (restored) {
      // After rollback proof, serve the restored incumbent on this connect too.
      const retried = await admit(restored, 'connect')
      if ('outcome' in retried) {
        return retried
      }
    }
    const deferredUpdate = await wslCerudendDeferredUpdate(slot, deployed, appVersion, {
      version: incumbentVersion,
      census: incumbent?.census
    })
    // Live-terminal deferrals keep the incumbent serving until Update/Force.
    if (
      incumbentVersion &&
      incumbent?.readiness &&
      isWaitingCerudendUpdateDeferral(deployed.code) &&
      // Another client may have activated since census; refuse stale incumbent assumptions.
      (await readCerudendActivationRecord(slot)).active === incumbentVersion
    ) {
      const serving = {
        fullVersion: incumbentVersion,
        readiness: incumbent.readiness
      }
      await pruneSupersededCerudendCandidates(slot, context.serverTarget, deployed.fullVersion)
      return { ...(await readyLaunch(serving)), deferredUpdate }
    }
    const launchBlocked = incumbent?.launchBlocked
    return {
      outcome: 'deferred',
      distro: name,
      ...deferredUpdate,
      ...(launchBlocked ? { launchBlocked } : {})
    }
  }
  clearCerudendUpdateFailedThisLaunch(failureHost)
  options.onStage?.('connecting')
  // A holder, not a let: control flow would not see the probe closure set it.
  const launch: { mode: WslCerudendLaunchMode } = { mode: 'unknown' }
  const probe = async () => {
    const answer = await probeWslActiveCerudend(
      context,
      localCerudendDir,
      deployed.fullVersion,
      signal
    )
    probed = { fullVersion: deployed.fullVersion, pid: answer.pid }
    launch.mode = answer.launch
    return answer.readiness
  }
  let notWslHost: WslHostDeferredUpdate | null = null
  let readiness: ServeReadiness
  if (deployed.outcome === 'already-active') {
    // A stopped distro ended the active slot with it; the one-fence deploy already woke it.
    await (woken ? null : wakeAlreadyActiveCerudend(slot))
    // Why once more: on a distro still booting, the cerudend the wake saw serving can exit before
    // the probe; that is a stopped slot to start, not a failed connect.
    readiness = await probe().catch(async (error: unknown) => {
      if (!(error instanceof CerudendActiveReadinessError) || error.verdict !== 'exited') {
        throw error
      }
      // A `wsl --shutdown` during a no-boot connect must not be undone by this second wake.
      if (options.requireRunning && !(await options.requireRunning())) {
        throw new WslDistroNotRunningError(name)
      }
      await wakeAlreadyActiveCerudend(slot)
      return probe()
    })
    // Started without the WSL host marker (#43632): restart it as one when no terminal or chat runs.
    if (launch.mode === 'other') {
      const relaunch = await relaunchAsWslHost({
        environmentId: target.id,
        context,
        slot,
        fullVersion: deployed.fullVersion,
        paired: options.pairedOffer ?? null,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name),
        readIncumbent: options.readIncumbent,
        reprobe: async () => ({ readiness: await probe(), launch: launch.mode })
      })
      if (!relaunch.ready) {
        return { outcome: 'deferred', distro: name, ...relaunch.deferredUpdate }
      }
      readiness = relaunch.readiness ?? readiness
      notWslHost = relaunch.deferredUpdate
    }
  } else {
    readiness = await probe()
  }
  await pruneWslCerudendVersionsUntilClean(target.id, {
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployed.fullVersion,
    readiness
  })
  const ready = await readyLaunch({ fullVersion: deployed.fullVersion, readiness })
  return notWslHost ? { ...ready, deferredUpdate: notWslHost } : ready

  async function readyLaunch(serving: {
    fullVersion: string
    readiness: ServeReadiness
  }): Promise<Extract<WslCerudendLaunch, { outcome: 'ready' }>> {
    // Every ready connect ends here, adopted or already serving included: the host serves.
    endCerudendLaunchBlockStreaksOn(transport)
    // The serving probe already read it; an admission that serves an incumbent did not.
    const pid =
      probed?.fullVersion === serving.fullVersion
        ? probed.pid
        : await readWslCerudendPid(context, serving.fullVersion, signal)
    return {
      outcome: 'ready',
      distro: name,
      distroId: await distroId,
      port: cerudendBoundPort(serving.readiness) ?? CERUDEND_MANAGED_REMOTE_PORT,
      fullVersion: serving.fullVersion,
      pid,
      readiness: serving.readiness,
      ...launchIdentity,
      ...(adoption.outcome === 'adopted'
        ? { adoptedInstance: { version: adoption.version, pid: adoption.pid } }
        : {})
    }
  }
}
