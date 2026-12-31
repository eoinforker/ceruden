/** A reconnect that found the same cerudend on the same port keeps its bridge; only its facts change. */
import type { WslCerudendConnection } from './wsl-cerudend-connection-types'
import type { WslCerudendLaunch } from './wsl-cerudend-launch-contract'

/** The connection with the launch's facts and offer, or null when none of them changed. */
export function refreshedWslCerudendConnection(
  connection: WslCerudendConnection,
  launch: Extract<WslCerudendLaunch, { outcome: 'ready' }>,
  pairingOffer: string
): WslCerudendConnection | null {
  const deferredUpdate = launch.deferredUpdate ?? null
  const changed =
    pairingOffer !== connection.pairingOffer ||
    launch.fullVersion !== connection.fullVersion ||
    launch.pid !== connection.pid ||
    JSON.stringify(deferredUpdate) !== JSON.stringify(connection.deferredUpdate)
  if (!changed) {
    return null
  }
  const { fullVersion, pid } = launch
  return { ...connection, pairingOffer, fullVersion, pid, deferredUpdate }
}
