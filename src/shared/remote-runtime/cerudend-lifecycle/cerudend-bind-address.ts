// SSH forwarding needs only loopback; network exposure must be an explicit operator choice.
import { BlockList, isIP } from 'node:net'

export const CERUDEND_LOOPBACK_BIND_HOST = '127.0.0.1'

const LOOPBACK_ADDRESSES = new BlockList()
LOOPBACK_ADDRESSES.addSubnet('127.0.0.0', 8, 'ipv4')
LOOPBACK_ADDRESSES.addAddress('::1', 'ipv6')

export class CerudendBindAddressError extends Error {
  readonly code = 'cerudend_invalid_bind_address'
}

/** Require literal IPs so DNS cannot silently choose a public/private bind interface. */
export function resolveCerudendBindHost(raw?: string): string {
  if (raw === undefined) {
    return CERUDEND_LOOPBACK_BIND_HOST
  }
  const value = raw.trim()
  if (value === '') {
    throw new CerudendBindAddressError('--bind expects an address')
  }
  if (value === 'localhost') {
    return CERUDEND_LOOPBACK_BIND_HOST
  }
  if (value.includes('%')) {
    throw new CerudendBindAddressError(
      `--bind does not support scoped IPv6 addresses (got '${value}'). Use an unscoped literal IPv6 address.`
    )
  }
  if (isIP(value) === 0) {
    throw new CerudendBindAddressError(
      `--bind expects a literal IP address (got '${value}'). Hostnames are refused because ` +
        'DNS decides which interface would be bound. Use 127.0.0.1 for loopback, or ' +
        '0.0.0.0 to expose every interface.'
    )
  }
  return value
}

/** BlockList canonicalizes literals, so expanded IPv6 and IPv4-mapped spellings of loopback match too. */
export function isLoopbackBindHost(host: string): boolean {
  // cerudend validates the raw flag before resolveCerudendBindHost maps 'localhost' to 127.0.0.1.
  const value = host.trim()
  if (value.toLowerCase() === 'localhost') {
    return true
  }
  const family = isIP(value)
  return family !== 0 && LOOPBACK_ADDRESSES.check(value, family === 6 ? 'ipv6' : 'ipv4')
}

export function bindHostIsNetworkExposed(host: string): boolean {
  return !isLoopbackBindHost(host)
}

export function describeCerudendBindExposure(host: string): string {
  return bindHostIsNetworkExposed(host)
    ? `cerudend is bound to ${host} and is reachable from the network. Anything that can reach ` +
        'this port can attempt pairing.'
    : `cerudend is bound to ${host} (local only). Reach it from another machine with an SSH ` +
        'local port-forward, or re-launch with --bind to expose it.'
}
