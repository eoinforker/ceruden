// Target claims preserve environment identity so interrupted deploys resume the same registration.
import { cerudendRecoveryRefusalError } from '../activation/cerudend-launch-blocked'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { randomUUID } from 'node:crypto'
import { assertRuntimeEnvironmentNotReconciling } from '../../../shared/remote-runtime/host-catalog/runtime-environment-reconciliation-record'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { addManagedCerudendEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-cerudend-store'
import {
  getCerudendSshDeployment,
  redactRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  CERUDEND_MANAGED_REMOTE_PORT,
  type CerudendManagedDeferral,
  type CerudendManagedDeployResult
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { getManagedCerudendFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-cerudend-ssh-owner'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import { materializeCerudendArtifact } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import {
  closeCerudendManagedTunnel,
  ensureCerudendManagedTunnel,
  startCerudendManagedTunnel
} from './cerudend-managed-tunnel'
import { recoverInterruptedCerudendActivation } from '../activation/cerudend-activation-recovery'
import { wakeAlreadyActiveCerudend } from './cerudend-already-active-wake'
import { readCerudendActivationRecord } from '../activation/cerudend-activation-record-store'
import {
  resolveCerudendRemoteContext,
  type CerudendRemoteContext
} from '../install/cerudend-remote-context'
import { deployCerudend } from '../install/cerudend-remote-deploy'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import {
  adoptRunningCerudendVersion,
  type CerudendRunningAdoption
} from '../activation/cerudend-running-version-adoption'
import { readLocalFullVersion } from '../install/remote-versioned-install'

import { CERUDEND_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/cerudend-installed-activation'
import { pruneManagedCerudendVersions } from './cerudend-managed-version-gc'
import { tunneledCerudendPairingCode } from './cerudend-tunneled-pairing'
import { resolveCerudendMigrationFence } from '../../ssh/migration-source/cerudend-migration-source-fence'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { findCollidingEnvironmentName } from '../../../shared/remote-runtime/host-catalog/runtime-environment-name-collision'
import { deployedCerudendTunnelChecks } from './cerudend-managed-tunnel-identity'
import {
  isForceableCerudendDeferral,
  managedCerudendDeployPolicy,
  managedCerudendSlot,
  probeManagedCerudendReadiness,
  requireManagedCerudendInfrastructure
} from './cerudend-managed-runtime-context'

export async function createManagedCerudendEnvironment(
  userDataPath: string,
  args: {
    name: string
    sshTargetId: string
    force?: boolean
    signal?: AbortSignal
    migration?: boolean
  }
): Promise<CerudendManagedDeployResult> {
  return runTargetLifecycle(args.sshTargetId, async () => {
    const { connectionManager, targetStore, claims } = requireManagedCerudendInfrastructure()
    const environmentId =
      getManagedCerudendFenceEnvironmentId(targetStore.getTarget(args.sshTargetId)) ?? randomUUID()
    // Duplicate/name checks before an add: a crash-zeroed list (#18766) must read as empty here.
    const environments = await listEnvironments(userDataPath, { recoverBlankStore: true })
    const registered = environments.find((entry) => entry.id === environmentId)
    if (registered) {
      assertRuntimeEnvironmentNotReconciling(registered)
      if (getCerudendSshDeployment(registered)?.sshTargetId !== args.sshTargetId) {
        throw new Error('The SSH target is owned by a server that is not deployed on it.')
      }
    }
    const namesake = findCollidingEnvironmentName(
      environments.filter((entry) => entry.id !== environmentId),
      args.name
    )
    if (namesake) {
      throw new Error(`A server named "${namesake.name}" already exists.`)
    }
    const current = targetStore.getTarget(args.sshTargetId)
    if (args.migration) {
      assertMigrationFence(userDataPath, current, environmentId, args.name)
    }
    const claimed = claims.claim(args.sshTargetId, environmentId, {
      ...(args.migration ? {} : { deployName: args.name }),
      ownerRecorded:
        Boolean(args.migration) || Boolean(current?.cerudendProvisioning) || Boolean(registered)
    })
    await claims.flush(args.signal)
    const targetGeneration = claimed.generation
    if (targetGeneration === undefined) {
      throw new Error(
        'The SSH registration for this host’s Ceruden server has no durable generation.'
      )
    }
    if (
      registered &&
      getCerudendSshDeployment(registered)?.sshTargetGeneration !== targetGeneration
    ) {
      throw new Error('The saved Ceruden server for this host has a stale SSH target generation.')
    }
    let environmentRegistered = false
    try {
      const connection = await connectionManager.connect(claimed)
      let context = await resolveCerudendRemoteContext(claimed, connection, args.signal)
      const slot = managedCerudendSlot(context, CERUDEND_MANAGED_REMOTE_PORT, args.signal)
      const recovery = await recoverInterruptedCerudendActivation(slot)
      if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
        // A guard refusal keeps its verdict, so a lasting one ends the retry ladder.
        throw cerudendRecoveryRefusalError(recovery)
      }
      if (recovery.outcome === 'recovered') {
        context = { ...context, activationRecord: await readCerudendActivationRecord(slot) }
      }
      if (registered) {
        environmentRegistered = true
        const current = await ensureCerudendManagedTunnel(userDataPath, registered.id)
        const activeVersion = context.activationRecord.active
        if (!activeVersion) {
          throw new Error('This host’s Ceruden server has no active runtime version.')
        }
        return {
          outcome: 'already-current',
          environment: redactRuntimeEnvironment(current),
          activeVersion
        }
      }
      const localCerudendDir = await materializeCerudendArtifact(context.serverTarget, {
        signal: args.signal
      })
      // Adopt before upload: only the paired incumbent can count terminals; redeploy would defer.
      const localVersion = readLocalFullVersion(localCerudendDir)
      const adopted = args.force
        ? null
        : await adoptRunningCerudendVersion(slot, context.activationRecord, localVersion)
      const { active } = context.activationRecord
      if (!adopted && !args.force && active && active !== localVersion) {
        // Wake may observe a peer's changed record; census admission must use that same record.
        context = { ...context, activationRecord: await readCerudendActivationRecord(slot) }
      }
      const serving: DeployedCerudend | CerudendManagedDeferral =
        adopted ??
        (await deployOwnCerudend(context, { ...slot, conn: connection }, localCerudendDir, args))
      if ('outcome' in serving) {
        return serving
      }
      // Read the bound port: the preferred port may belong to another host process.
      const tunnel = deployedCerudendTunnelChecks(serving.readiness, serving.reprobe)
      const localPort = await startCerudendManagedTunnel(
        environmentId,
        claimed,
        connection,
        tunnel.remotePort,
        { ...tunnel, preferredPort: CERUDEND_MANAGED_REMOTE_PORT }
      )
      const environment = await addManagedCerudendEnvironment(userDataPath, {
        id: environmentId,
        name: args.name,
        pairingCode: tunneledCerudendPairingCode(tunnel.readiness(), localPort),
        cerudendDeployment: {
          sshTargetId: claimed.id,
          sshTargetGeneration: targetGeneration,
          localPort,
          remotePort: CERUDEND_MANAGED_REMOTE_PORT
        }
      })
      environmentRegistered = true
      return {
        outcome: serving.created ? 'created' : 'already-current',
        environment: redactRuntimeEnvironment(environment),
        activeVersion: serving.version
      }
    } finally {
      if (!environmentRegistered) {
        await closeCerudendManagedTunnel(environmentId).catch(() => undefined)
      }
    }
  })
}

type DeployedCerudend = CerudendRunningAdoption & { created?: true }

async function deployOwnCerudend(
  context: CerudendRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedCerudendSlot>,
  localCerudendDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedCerudend | CerudendManagedDeferral> {
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this deploy.
  const hold = await holdWslForSshUpgrade(context, args.signal)
  try {
    return await deployHeldCerudend(context, slot, localCerudendDir, args)
  } finally {
    hold?.release()
  }
}

async function deployHeldCerudend(
  context: CerudendRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedCerudendSlot>,
  localCerudendDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedCerudend | CerudendManagedDeferral> {
  const appVersion = getAppEnvironment().getVersion()
  const deployResult = await deployCerudend({
    ...slot,
    localCerudendDir,
    target: context.serverTarget,
    ...managedCerudendDeployPolicy(context, appVersion, args.force ? 'force' : 'connect'),
    force: args.force,
    appVersion
  })
  if (deployResult.outcome === 'installed-not-activated') {
    return {
      outcome: 'deferred',
      candidateVersion: deployResult.fullVersion,
      code: deployResult.code,
      reason: deployResult.reason,
      ...(deployResult.liveTerminals !== undefined
        ? { liveTerminals: deployResult.liveTerminals }
        : {}),
      forceable:
        isForceableCerudendDeferral(deployResult) ||
        deployResult.code === CERUDEND_ACTIVATION_POLICY_REFUSED_CODE
    }
  }
  if (deployResult.outcome === 'already-active') {
    await wakeAlreadyActiveCerudend(slot)
  }
  const reprobe = () =>
    probeManagedCerudendReadiness(context, localCerudendDir, deployResult.fullVersion, args.signal)
  const readiness = await reprobe()
  await pruneManagedCerudendVersions({
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployResult.fullVersion,
    readiness
  })
  return {
    version: deployResult.fullVersion,
    readiness,
    reprobe,
    ...(deployResult.outcome === 'already-active' ? {} : { created: true as const })
  }
}

function assertMigrationFence(
  userDataPath: string,
  target: SshTarget | undefined,
  environmentId: string,
  name: string
): void {
  const fence = target ? resolveCerudendMigrationFence(userDataPath, target) : null
  if (
    fence?.state !== 'fenced' ||
    fence.cutover.destinationEnvironmentId !== environmentId ||
    fence.cutover.destinationName !== name
  ) {
    throw new Error('cerudend_migration_fence_required')
  }
}
