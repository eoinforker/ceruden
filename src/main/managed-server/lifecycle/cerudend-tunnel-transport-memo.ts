export type CerudendTunnelTransport = 'tcp_forward' | 'stdio_bridge'

const transports = new Map<string, CerudendTunnelTransport>()

export function rememberCerudendTunnelTransport(
  targetId: string,
  transport: CerudendTunnelTransport
): void {
  transports.set(targetId, transport)
}

export function knownCerudendTunnelTransport(targetId: string): CerudendTunnelTransport | null {
  return transports.get(targetId) ?? null
}
