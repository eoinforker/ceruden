/** C7 supplies visible demand; these production probes serve the WSL liveness supervisor. */
import {
  probeThenWatchWslCerudendBridges,
  type WslCerudendBridgeActivity
} from './wsl-cerudend-bridge-activity'
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import {
  type CerudendTerminalCensus,
  UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { requestCerudendTerminalCensus } from '../../managed-server/lifecycle/cerudend-terminal-census-client'
import { subscribeSystemPowerLifecycle } from '../../power/system-power-lifecycle'
import {
  deferUntilWslDistroRunning,
  readSettledConfirmedRunningWslDistros
} from '../discovery/wsl-background-distro-gate'
import { readWslCerudendLivenessRunning } from './wsl-cerudend-liveness-running-read'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { readWslGuestIdentity } from '../execution/wsl-guest-process-identity'
import type { WslCerudendConnection } from './wsl-cerudend-connection-types'
import type { WslCerudendConnectionManager } from './wsl-cerudend-connection'
import { defaultWslCerudendEnvironmentId } from './wsl-cerudend-deploy'
import { requireConfirmedRunning } from './wsl-cerudend-connection-errors'
import { WslCerudendLivenessSupervisor } from './wsl-cerudend-liveness-supervisor'
import { withStopFencedWslLivenessTransport } from './wsl-cerudend-liveness-transport'
import { assertBackgroundStillRunning } from './wsl-cerudend-background-stop-fences'
import { openWslCerudendWatch, unverifiableWslCerudendWatch } from './wsl-cerudend-watch'
import { isWslHostIdleStopped } from '../host-lifecycle/wsl-host-idle-stop'

function targetFor(distro: string, environmentId = defaultWslCerudendEnvironmentId(distro)) {
  return { kind: 'wsl' as const, id: environmentId, distro, label: distro }
}

/** Every session counts (activation time 0): liveness asks how many survived, not how new. */
function collectWslCerudendCensus(
  connection: WslCerudendConnection
): Promise<CerudendTerminalCensus> {
  const offer = parsePairingCode(connection.pairingOffer)
  return offer
    ? requestCerudendTerminalCensus(pairedRuntimeConnectionFromOffer(offer), 0)
    : Promise.resolve(UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS)
}

export function createWslCerudendLivenessSupervisor(options: {
  manager: WslCerudendConnectionManager
  bridgeActivity: WslCerudendBridgeActivity
  holder: WslDistroHolder
  hasUserVisibleWork: (distro: string) => boolean | Promise<boolean>
}): WslCerudendLivenessSupervisor {
  return new WslCerudendLivenessSupervisor({
    manager: options.manager,
    readRunning: readWslCerudendLivenessRunning,
    readIdentity: (distro, cerudendPid) =>
      withStopFencedWslLivenessTransport(
        targetFor(distro),
        (transport) => readWslGuestIdentity(transport, cerudendPid),
        () => null
      ),
    openWatch: (connection) =>
      probeThenWatchWslCerudendBridges(
        () =>
          withStopFencedWslLivenessTransport(
            targetFor(connection.distro, connection.environmentId),
            (transport) => openWslCerudendWatch(transport, connection.remotePort),
            unverifiableWslCerudendWatch
          ),
        options.bridgeActivity,
        connection.environmentId
      ),
    collectCensus: collectWslCerudendCensus,
    hasUserVisibleWork: options.hasUserVisibleWork,
    // Registered hosts use the default id; the idle-stop close lands before the exit's settle ends.
    wasIdleStopped: (distro) => isWslHostIdleStopped(defaultWslCerudendEnvironmentId(distro)),
    deferUntilRunning: deferUntilWslDistroRunning,
    requireRunning: async (distro) =>
      requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro),
    assertStillRunning: assertBackgroundStillRunning,
    // Liveness is background work: the holder may re-spawn only into a distro that runs (E9).
    ensureHolder: (distro) =>
      options.holder.ensureHeld(distro, {
        requireRunning: async () =>
          requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro)
      }),
    subscribePower: subscribeSystemPowerLifecycle
  })
}
