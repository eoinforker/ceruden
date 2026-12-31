// Lost channels drop their sockets but keep the listener; tunnel reconnect logic owns recovery.
import { CerudendStdioBridgeUnavailableError } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import type { CerudendHostTransport } from '../install/cerudend-host-transport'
import {
  checkCerudendStdioBridge,
  openCerudendStdioBridgeChannel,
  resolveCerudendStdioBridge,
  type CerudendStdioBridge
} from './cerudend-stdio-bridge'
import { listenCerudendStdioBridge } from './cerudend-stdio-bridge-listener'

import type { RemoteCommandChannel } from '../install/remote-install-transport'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import type {
  PortForwardStartOptions,
  SshPortForwardProvider,
  StartedPortForward
} from '../../ssh/port-forwarding/ssh-port-forward-provider'

export type CerudendStdioBridgeDependencies = {
  resolveBridge: (conn: CerudendHostTransport, port: number) => Promise<CerudendStdioBridge>
  checkBridge: (conn: CerudendHostTransport, bridge: CerudendStdioBridge) => Promise<unknown>
  openChannel: (
    conn: CerudendHostTransport,
    bridge: CerudendStdioBridge
  ) => Promise<RemoteCommandChannel>
}

export const CERUDEND_STDIO_BRIDGE_DEPENDENCIES: CerudendStdioBridgeDependencies = {
  resolveBridge: resolveCerudendStdioBridge,
  checkBridge: checkCerudendStdioBridge,
  openChannel: openCerudendStdioBridgeChannel
}

export class CerudendStdioBridgePortForwardProvider implements SshPortForwardProvider {
  constructor(
    private readonly dependencies: CerudendStdioBridgeDependencies = CERUDEND_STDIO_BRIDGE_DEPENDENCIES
  ) {}

  canHandle(conn: SshConnection): boolean {
    return conn.getClient() !== null || conn.usesSystemSshTransport()
  }

  start(conn: SshConnection, options: PortForwardStartOptions): Promise<StartedPortForward> {
    return startCerudendStdioBridge(conn, options, this.dependencies)
  }
}

export async function startCerudendStdioBridge(
  host: CerudendHostTransport,
  options: PortForwardStartOptions,
  deps: CerudendStdioBridgeDependencies,
  maxChannels?: number
): Promise<StartedPortForward> {
  let bridge: Promise<CerudendStdioBridge> | null = null
  // Retry failed bridge resolution on the next socket.
  const resolveBridge = (): Promise<CerudendStdioBridge> => {
    bridge ??= deps.resolveBridge(host, options.remotePort).catch((error: unknown) => {
      bridge = null
      throw error
    })
    return bridge
  }
  try {
    await deps.checkBridge(host, await resolveBridge())
  } catch (error) {
    if (error instanceof CerudendStdioBridgeUnavailableError) {
      throw error
    }
    // Lost contact does not prove bridge absence; let new sockets resolve it again.
    console.warn('[ssh] Ceruden stdio bridge check was unverifiable:', error)
  }
  return listenCerudendStdioBridge(
    options,
    async () => {
      const resolved = await resolveBridge()
      return { channel: await deps.openChannel(host, resolved), mode: resolved.mode }
    },
    maxChannels
  )
}
