import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import { probeManagedCerudendTunnel } from './cerudend-managed-tunnel-resume'
import { ensureManagedCerudendServing } from './cerudend-managed-serving'
import {
  noteManagedCerudendTunnelsLoaded,
  onForgetManagedCerudendAutomaticFailures
} from './cerudend-managed-loaded-state'
import { CerudendManagedTunnelManager } from './cerudend-managed-tunnel-manager'
import { buildOnBindableLocalPort } from './cerudend-managed-tunnel-local-port'
import { getRemoteRuntimeSharedControlAnsweredAt } from '../../ipc/runtime-environments/connections/runtime-environment-shared-control-answers'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'
import {
  MANAGED_CERUDEND_TUNNEL_TARGETING,
  type CerudendTunnelStartChecks
} from './cerudend-managed-tunnel-target'
import {
  liveManagedCerudendPairingRepairDeps,
  ManagedCerudendPairingRepairs,
  pairingRevisionOf
} from './cerudend-managed-pairing-repair'
import {
  buildWithPairingRepair,
  type ManagedCerudendPairingRecovery
} from './cerudend-managed-tunnel-pairing-recovery'

const managedTunnels = new CerudendManagedTunnelManager({
  getConnectionManager: getSshConnectionManager,
  getTargetStore: getSshTargetRegistryStore,
  targeting: MANAGED_CERUDEND_TUNNEL_TARGETING,
  ensureServing: (input) =>
    ensureManagedCerudendServing({
      ...input,
      probe: probeManagedCerudendTunnel,
      answeredAt: getRemoteRuntimeSharedControlAnsweredAt
    })
})

const pairingRepairs = new Map<string, ManagedCerudendPairingRepairs>()

function pairingRecovery(userDataPath: string): ManagedCerudendPairingRecovery {
  let repairs = pairingRepairs.get(userDataPath)
  if (!repairs) {
    repairs = new ManagedCerudendPairingRepairs(liveManagedCerudendPairingRepairDeps(userDataPath))
    pairingRepairs.set(userDataPath, repairs)
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    repairs,
    ensure: (environment) =>
      managedTunnels.ensure(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, environment.id)
      )
  }
}

/** Return stored credentials: tunnel repair may have replaced the pairing. */
export async function ensureCerudendManagedTunnel(
  userDataPath: string,
  selector: string
): Promise<KnownRuntimeEnvironment> {
  const { id } = await resolveEnvironment(userDataPath, selector)
  await buildOnBindableLocalPort(userDataPath, id, () =>
    buildWithPairingRepair(pairingRecovery(userDataPath), id, (environment) =>
      managedTunnels.ensure(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, id)
      )
    )
  )
  return await resolveEnvironment(userDataPath, id)
}

export async function rebuildCerudendManagedTunnel(
  userDataPath: string,
  selector: string
): Promise<'built' | 'repaired'> {
  const { id } = await resolveEnvironment(userDataPath, selector)
  return buildOnBindableLocalPort(userDataPath, id, () =>
    buildWithPairingRepair(pairingRecovery(userDataPath), id, (environment) =>
      managedTunnels.rebuild(
        environment,
        async () => await resolveEnvironmentOrNull(userDataPath, id)
      )
    )
  )
}

/** Reprove pinned-server refusal before repair; foreign servers must fail identity validation. */
export function recoverRefusedManagedCerudendPairing(
  userDataPath: string,
  environmentId: string
): Promise<'built' | 'repaired'> {
  return rebuildCerudendManagedTunnel(userDataPath, environmentId)
}

/** Ignore failures belonging to older pairing revisions. */
export async function managedCerudendPairingFailureStands(
  userDataPath: string,
  environmentId: string
): Promise<boolean> {
  const environment = await resolveEnvironmentOrNull(userDataPath, environmentId)
  return (
    environment !== null &&
    (pairingRepairs
      .get(userDataPath)
      ?.standingFailure(environmentId, pairingRevisionOf(environment)) ?? null) !== null
  )
}

onForgetManagedCerudendAutomaticFailures((userDataPath, environmentId) =>
  pairingRepairs.get(userDataPath)?.forgetFailures(environmentId)
)

async function resolveEnvironmentOrNull(userDataPath: string, id: string) {
  try {
    return await resolveEnvironment(userDataPath, id)
  } catch {
    return null
  }
}

export function verifyManagedTunnelServing(environment: KnownRuntimeEnvironment) {
  return managedTunnels.verifyServing(environment)
}

// System SSH forwards have independent processes and can outlive Ceruden.
export function shutdownCerudendManagedTunnels(): Promise<void> {
  return managedTunnels.shutdown()
}

export function recoverCerudendManagedTunnelsAfterHostResume(
  userDataPath: string,
  options: { attempts: number; timeoutMs: number }
): Promise<void> {
  return managedTunnels.recoverAfterHostResume({
    ...options,
    resolveEnvironment: async (environmentId) =>
      await resolveEnvironmentOrNull(userDataPath, environmentId)
  })
}

noteManagedCerudendTunnelsLoaded({
  shutdown: shutdownCerudendManagedTunnels,
  close: (environmentId) => closeCerudendManagedTunnel(environmentId),
  recoverAfterHostResume: recoverCerudendManagedTunnelsAfterHostResume
})

export function startCerudendManagedTunnel(
  environmentId: string,
  target: SshTarget,
  connection: SshConnection,
  remotePort: number,
  checks?: CerudendTunnelStartChecks
): Promise<number> {
  return managedTunnels.start(environmentId, target, connection, remotePort, checks)
}

export function closeCerudendManagedTunnel(environmentId: string): Promise<void> {
  return managedTunnels.close(environmentId)
}

export function closeCerudendManagedTunnelsForTarget(targetId: string): Promise<void> {
  return managedTunnels.closeTarget(targetId)
}
