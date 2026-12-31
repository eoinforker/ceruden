/** D2: each accepted loopback socket owns a pinned-Node wsl.exe stdio bridge. Avoid WSL localhost forwarding, whose startup refusal window and network-mode dependence make it unreliable. */
import {
  observeWslCerudendBridgeChannel,
  type WslCerudendBridgeChannelEvents
} from './wsl-cerudend-bridge-activity'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'
import {
  CERUDEND_STDIO_BRIDGE_DEPENDENCIES,
  startCerudendStdioBridge,
  type CerudendStdioBridgeDependencies
} from '../../managed-server/lifecycle/cerudend-stdio-bridge-provider'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import { wasWslDistroLastSeenRunningSettled } from '../discovery/wsl-background-distro-gate'
import { WSL_UNC_RUNNING_LEASE_MS } from '../filesystem/wsl-path-blocked-distro'
import { assertWslUncPathRunning } from '../filesystem/wsl-unc-access-gate'

// One wsl.exe per socket and no SSH MaxSessions to share; this only bounds a leaky client's spawns.
const WSL_CERUDEND_STDIO_BRIDGE_MAX_CHANNELS = 64

export type WslCerudendStdioBridgeOptions = {
  environmentId: string
  /** The distro each bridge child runs in; a dial is refused while it is stopped (E9). */
  distro: string
  /** cerudend's loopback port inside the distro. */
  remotePort: number
  /** 0 picks a free one. */
  localPort: number
  label: string
  /** Each bridged socket's lifetime, for the liveness watch that rides the desktop's sockets. */
  events?: WslCerudendBridgeChannelEvents
}

export function listenWslCerudendStdioBridge(
  transport: CerudendHostTransport,
  options: WslCerudendStdioBridgeOptions,
  dependencies: CerudendStdioBridgeDependencies = CERUDEND_STDIO_BRIDGE_DEPENDENCIES
): Promise<StartedPortForward> {
  const { distro, events } = options
  return startCerudendStdioBridge(
    transport,
    {
      id: `wsl-cerudend:${options.environmentId}`,
      connectionId: options.environmentId,
      localHost: '127.0.0.1',
      localPort: options.localPort,
      remoteHost: '127.0.0.1',
      remotePort: options.remotePort,
      label: options.label
    },
    {
      ...dependencies,
      openChannel: async (conn, bridge) => {
        // Without a live bridge, an external stop can go unnoticed and the next spawn would boot WSL.
        if (
          !events?.proving() ||
          !wasWslDistroLastSeenRunningSettled(distro, { maxAgeMs: WSL_UNC_RUNNING_LEASE_MS })
        ) {
          await assertWslUncPathRunning('', distro, { fresh: true })
        }
        const channel = await dependencies.openChannel(conn, bridge)
        return events ? observeWslCerudendBridgeChannel(channel, events) : channel
      }
    },
    WSL_CERUDEND_STDIO_BRIDGE_MAX_CHANNELS
  )
}

type WslCerudendStdioBridgeListen = (
  transport: CerudendHostTransport,
  options: WslCerudendStdioBridgeOptions
) => Promise<StartedPortForward>

/** A persisted local port may be taken by now; a free one beats no connection. */
export async function listenWslCerudendStdioBridgeOnPreferredPort(
  transport: CerudendHostTransport,
  options: WslCerudendStdioBridgeOptions,
  listen: WslCerudendStdioBridgeListen = listenWslCerudendStdioBridge
): Promise<StartedPortForward> {
  try {
    return await listen(transport, options)
  } catch (error) {
    if (options.localPort === 0) {
      throw error
    }
    console.warn(
      `[wsl] Could not rebind local port ${options.localPort}; picking another:`,
      error instanceof Error ? error.message : error
    )
    return listen(transport, { ...options, localPort: 0 })
  }
}
