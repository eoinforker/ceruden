/** Use the managed SSH repair gate for refused WSL enrollment: serialize, cap attempts and require the pinned host key. Read new offers inside the local distro. */
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  findWslHostDeployment,
  refreshWslHostPairing
} from '../../../shared/remote-runtime/host-store/runtime-environment-wsl-host-store'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { readActiveManagedCerudendReadiness } from '../../managed-server/lifecycle/cerudend-managed-bound-port'
import {
  ManagedCerudendPairingRepairs,
  type ManagedCerudendPairingRepairDeps
} from '../../managed-server/lifecycle/cerudend-managed-pairing-repair'

import { CerudendManagedPairingRepairFailedError } from '../../managed-server/lifecycle/cerudend-managed-pairing-repair-failure'
import { notifyManagedCerudendPairingRepaired } from '../../managed-server/lifecycle/cerudend-managed-pairing-repaired-listener'
import type { WslCerudendHostTarget } from './wsl-cerudend-host-target'
import {
  type WslCerudendHostTransport,
  createWslCerudendHostTransport
} from './wsl-cerudend-host-transport'
import type { WslCerudendPairingRecovery } from './wsl-cerudend-pairing-identity'
import {
  assertBackgroundStillRunning,
  assertNoBackgroundStopAtSpawn,
  isBackgroundFenced,
  proveBackgroundRunningNow
} from './wsl-cerudend-background-stop-fences'

type WslCerudendHostAccess = { target: WslCerudendHostTarget; connection: WslCerudendHostTransport }

export function liveWslCerudendPairingRepairDeps(
  userDataPath: string
): ManagedCerudendPairingRepairDeps<WslCerudendHostAccess> {
  const record = async (environmentId: string) => {
    const found = await findWslHostDeployment(userDataPath, environmentId)
    if (!found) {
      throw new CerudendManagedPairingRepairFailedError('this server is not a WSL host')
    }
    return found
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    connect: async (environment: KnownRuntimeEnvironment) => {
      const target: WslCerudendHostTarget = {
        kind: 'wsl',
        id: environment.id,
        distro: (await record(environment.id)).distro,
        label: environment.name
      }
      // A no-boot connect's repair runs after its deploy, under its still-held stop fence (E9). A
      // terminate nothing has reported yet leaves no note or mark, so each wsl.exe first reads the
      // running list; no command loop, whose sync start can't await that read (repairs are rare).
      const background = isBackgroundFenced(target.distro)
      const connection = createWslCerudendHostTransport({ target, commandLoops: !background })
      if (background) {
        connection.gateSpawns(
          () => assertNoBackgroundStopAtSpawn(target.distro),
          () => proveBackgroundRunningNow(target.distro)
        )
      }
      return { target, connection }
    },
    readReadiness: async (access) => {
      try {
        // A dial the terminate killed may precede this repair: a background one re-proves first.
        await assertBackgroundStillRunning(access.target.distro)
        return await readActiveManagedCerudendReadiness(access)
      } finally {
        access.connection.dispose()
      }
    },
    ports: async (environment) => {
      const found = await findWslHostDeployment(userDataPath, environment.id)
      return found ? { localPort: found.localPort, remotePort: found.remotePort } : null
    },
    refresh: async (environmentId, pairingCode) => {
      const { localPort, remotePort } = await record(environmentId)
      return (
        await refreshWslHostPairing(userDataPath, environmentId, {
          pairingCode,
          localPort,
          remotePort
        })
      ).environment
    },
    repaired: notifyManagedCerudendPairingRepaired,
    now: Date.now
  }
}

/** One gate per desktop, so the cap and a standing failure hold across every WSL connect. */
export function createWslCerudendPairingRecovery(
  userDataPath: string,
  deps: ManagedCerudendPairingRepairDeps<WslCerudendHostAccess> = liveWslCerudendPairingRepairDeps(
    userDataPath
  )
): Omit<WslCerudendPairingRecovery, 'environmentId'> {
  return { repairs: new ManagedCerudendPairingRepairs(deps), resolve: deps.resolve }
}
