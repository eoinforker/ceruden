import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { CerudendTunnelIdentity } from '../../managed-server/lifecycle/cerudend-managed-tunnel-identity'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import type { WslCerudendConnectionStatus } from './wsl-cerudend-connection-status'
import type { WslCerudendDeployOptions, WslCerudendLaunch } from './wsl-cerudend-launch-contract'
import type { WslCerudendHostTarget } from './wsl-cerudend-host-target'
import type { WslCerudendPairingRecovery } from './wsl-cerudend-pairing-identity'
import type { WslCerudendStdioBridgeOptions } from './wsl-cerudend-stdio-bridge'

/** One open bridge to a distro's cerudend, as the connection manager publishes it. */
export type WslCerudendConnection = {
  distro: string
  environmentId: string
  /** The loopback port on this machine the pairing offer points at. */
  localPort: number
  /** cerudend's port inside the distro. */
  remotePort: number
  fullVersion: string
  /** cerudend's pid inside the distro, from its pid file; null when unreadable. */
  pid: number | null
  /** The Linux account cerudend runs as; null when the launch couldn't read it. */
  linuxUser: string | null
  /** The distro's default account when it differs from `linuxUser`. */
  defaultLinuxUser: string | null
  /** cerudend's pairing code, with its endpoint rewritten to `ws://127.0.0.1:<localPort>`. */
  pairingOffer: string
  /** An app update the incumbent `fullVersion` is waiting to take (live terminals). */
  deferredUpdate: WslHostDeferredUpdate | null
  close(): Promise<void>
}

export type WslCerudendConnectionDependencies = {
  holder?: WslDistroHolder
  getPairingOffer?: (environmentId: string) => PairingOffer | null | Promise<PairingOffer | null>
  /** The bridge port the host's record saved: rebinding it keeps the pairing across app restarts. */
  recordedLocalPort?: (environmentId: string) => number | null | Promise<number | null>
  deployAndLaunch?: (
    distro: string,
    options: WslCerudendDeployOptions
  ) => Promise<WslCerudendLaunch>
  createTransport?: (target: WslCerudendHostTarget) => CerudendHostTransport
  listen?: (
    transport: CerudendHostTransport,
    options: WslCerudendStdioBridgeOptions
  ) => Promise<StartedPortForward>
  verifyIdentity?: (
    pairingOffer: string,
    readiness: ServeReadiness
  ) => Promise<CerudendTunnelIdentity>
  /** Re-pairs a refused enrolled token; without it a refusal fails the connect. */
  pairingRecovery?: Omit<WslCerudendPairingRecovery, 'environmentId'>
  /** A connection (re)opened, its offer changed, or its status moved; null once it closed. */
  onChange?: (
    distro: string,
    connection: WslCerudendConnection | null,
    status: WslCerudendConnectionStatus
  ) => void
}
