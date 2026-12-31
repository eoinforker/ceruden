import { isIP } from 'node:net'
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'
import {
  isVirtualBridgeInterface,
  selectAutoAdvertisedPairingAddress
} from '../../../../../../shared/remote-runtime/pairing/pairing-address-auto-selection'
import { isLinkLocalAddress } from '../../../../../../shared/network/link-local-address'
import { isPairingWildcardHostname } from '../../../../../../shared/network/pairing-url'
import { classifyRemotePairingHostname } from '../../../../../../shared/remote-runtime/pairing/remote-pairing-address'
import { isTailnetIPv4Address } from '../../../../../../shared/network/tailnet-address'
import { getWindowsDefaultRouteInterfaceNames } from './windows-default-route-interfaces'
import { getLinuxUsbTetherInterfaceNames } from './linux-usb-tether-interfaces'

export type NetworkInterface = {
  name: string
  address: string
  hasDefaultRoute?: boolean
  tunnel?: boolean
  tailscale?: boolean
}

// VPN/TUN adapters by their usual names on macOS, Linux and Windows.
const TUNNEL_INTERFACE_NAME_PATTERN =
  /^(?:utun|tun|tap|wg|ppp|ipsec|gpd)\d+$|^zt[0-9a-z]{8}$|^(?:ZeroTier One|OpenVPN|SSLCon|NordLynx|CloudflareWARP|Mullvad|ProtonVPN)\b|(?:^|[\s_-])tun\d*$/i
const NO_HARDWARE_ADDRESS = '00:00:00:00:00:00'

/**
 * A layer-3 tunnel has no hardware address on any platform, which also catches a TUN with a
 * custom name; real Wi-Fi and Ethernet adapters always have one. Windows TUN adapters can hold the
 * default route, so route evidence alone would advertise them.
 */
export function isTunnelPairingInterface(name: string, mac: string): boolean {
  return mac === NO_HARDWARE_ADDRESS || TUNNEL_INTERFACE_NAME_PATTERN.test(name)
}

/**
 * Twingate, WARP and carriers also use 100.64/10, and macOS names every VPN utunN, so a Tailscale
 * adapter is one Tailscale named (tailscale0, Tailscale) or one holding its fd7a:115c:a1e0::/48 address.
 */
function isTailscaleAdapter(name: string, addrs: readonly NetworkInterfaceInfo[]): boolean {
  return (
    /^tailscale/i.test(name) ||
    addrs.some(
      (addr) => addr.family === 'IPv6' && addr.address.toLowerCase().startsWith('fd7a:115c:a1e0:')
    )
  )
}

export type DefaultRouteInterfaceLookup = () => Promise<ReadonlySet<string> | null>

// 0.0.0.0 cannot accept IPv6; only an IPv6 bind can offer both families (#31161).
// `host` is a canonical IP literal.
function listenerServesFamily(host: string, family: 'IPv4' | 'IPv6'): boolean {
  const listenerFamily = isIP(host)
  if (listenerFamily === 6 && /^[0:]+$/.test(host)) {
    return true
  }
  // An IPv4-mapped bind (`::ffff:0.0.0.0`) accepts only IPv4.
  if (listenerFamily === 6 && host.startsWith('::ffff:')) {
    return family === 'IPv4'
  }
  return listenerFamily === (family === 'IPv6' ? 6 : 4)
}

function isProxyFakeIpIPv4Address(address: string): boolean {
  return /^198\.(?:18|19)\./.test(address)
}

/** `listenerHost` is the WS listener's network bind; only addresses it answers on are offered. */
export async function getPairingNetworkInterfaces(
  listenerHost: string,
  getDefaultRouteInterfaceNames: DefaultRouteInterfaceLookup = getWindowsDefaultRouteInterfaceNames
): Promise<NetworkInterface[]> {
  const pinned = pinnedListenerAddress(listenerHost)
  if (pinned === null) {
    return []
  }
  const pinnedCanonical = pinned === undefined ? undefined : canonicalIpLiteral(pinned)
  const listenerCanonical = canonicalIpLiteral(listenerHost)
  const result: NetworkInterface[] = []
  const interfaces = networkInterfaces()
  const usbTetherNames = await getLinuxUsbTetherInterfaceNames(Object.keys(interfaces))
  const hasHyperVInterface = Object.keys(interfaces).some((name) => /^vEthernet /i.test(name))
  // Unknown default route cannot attest vEthernet reachability.
  const defaultRouteInterfaceNames = hasHyperVInterface
    ? await getDefaultRouteInterfaceNames()
    : new Set<string>()
  const normalizedDefaultRouteInterfaceNames =
    defaultRouteInterfaceNames === null
      ? null
      : new Set([...defaultRouteInterfaceNames].map((name) => name.toLowerCase()))

  for (const [name, addrs] of Object.entries(interfaces)) {
    const tailscaleAdapter = isTailscaleAdapter(name, addrs ?? [])
    for (const addr of addrs ?? []) {
      if (
        addr.internal ||
        (addr.family !== 'IPv4' && addr.family !== 'IPv6') ||
        (addr.family === 'IPv4' && isProxyFakeIpIPv4Address(addr.address)) ||
        // An APIPA/idle adapter's 169.254 or fe80 address is never dialable from the phone.
        isLinkLocalAddress(addr.address) ||
        (pinnedCanonical !== undefined && canonicalIpLiteral(addr.address) !== pinnedCanonical)
      ) {
        continue
      }
      if (!listenerServesFamily(listenerCanonical, addr.family)) {
        continue
      }
      const isTailnetIpv6 =
        addr.family === 'IPv6' && addr.address.toLowerCase().startsWith('fd7a:115c:a1e0:')
      const tailscale = tailscaleAdapter && (isTailnetIPv4Address(addr.address) || isTailnetIpv6)
      result.push({
        name,
        address: addr.address,
        ...(normalizedDefaultRouteInterfaceNames?.has(name.toLowerCase())
          ? { hasDefaultRoute: true }
          : {}),
        ...(tailscale
          ? { tailscale: true }
          : isTunnelPairingInterface(name, addr.mac)
            ? { tunnel: true }
            : {})
      })
    }
  }
  return result.sort((a, b) => rankInterface(a, usbTetherNames) - rankInterface(b, usbTetherNames))
}

function rankInterface(iface: NetworkInterface, usbTetherNames: ReadonlySet<string>): number {
  const { name, address, hasDefaultRoute, tunnel } = iface
  if (iface.tailscale) {
    return 0
  }
  // Adapter class before family: real, then tunnels and USB tethers (one VPN or one phone can dial
  // them), then bridges (never auto-advertised).
  const classRank = isVirtualBridgeInterface(name, hasDefaultRoute)
    ? 4
    : tunnel || usbTetherNames.has(name)
      ? 2
      : 0
  // The default-route adapter is the one the LAN reaches; it wins ties within its class.
  const defaultRouteBonus = hasDefaultRoute ? 0.5 : 0
  return classRank + (address.includes(':') ? 2 : 1) - defaultRouteBonus
}

// Every spelling of an IPv6 literal (`::`, `0:0:0:0:0:0:0:1`, `::ffff:127.0.0.1`) compares alike.
function canonicalIpLiteral(address: string): string {
  const host = address.replace(/^\[|\]$/g, '')
  return isIP(host) === 6 ? new URL(`http://[${host}]`).hostname.slice(1, -1) : host
}

/** A pinned listener answers only on its own address, and on none a client can dial when it is loopback; undefined for a wildcard listener. */
export function pinnedListenerAddress(listenerHost: string): string | null | undefined {
  const host = listenerHost.replace(/^\[|\]$/g, '')
  const canonical = canonicalIpLiteral(host)
  if (isPairingWildcardHostname(canonical)) {
    return undefined
  }
  return classifyRemotePairingHostname(canonical) === 'loopback' ? null : host
}

export async function getDefaultPairingAddress(
  listenerHost: string,
  getDefaultRouteInterfaceNames: DefaultRouteInterfaceLookup = getWindowsDefaultRouteInterfaceNames
): Promise<string | null> {
  const pinned = pinnedListenerAddress(listenerHost)
  if (pinned !== undefined) {
    return pinned
  }
  return (
    selectAutoAdvertisedPairingAddress(
      await getPairingNetworkInterfaces(listenerHost, getDefaultRouteInterfaceNames)
    ) ?? null
  )
}

export type TailscaleMagicDnsLookup = () => Promise<string | null>

const MAGIC_DNS_CACHE_MS = 30_000
const MAGIC_DNS_TIMEOUT_MS = 1_500
let cachedMagicDns: { promise: Promise<string | null>; settledAt: number | null } | null = null

export function readCachedTailscaleMagicDnsName(
  now: () => number = Date.now
): Promise<string | null> {
  if (
    cachedMagicDns &&
    (cachedMagicDns.settledAt === null || now() - cachedMagicDns.settledAt < MAGIC_DNS_CACHE_MS)
  ) {
    return cachedMagicDns.promise
  }
  const entry: { promise: Promise<string | null>; settledAt: number | null } = {
    promise: (async () => {
      try {
        const { getTailscaleStatus } = await import('../../../../../tailscale-serve/daemon-status')
        const status = await getTailscaleStatus({ timeoutMs: MAGIC_DNS_TIMEOUT_MS })
        if (!status.ok || !status.value.running || !status.value.magicDnsName) {
          return null
        }
        return status.value.magicDnsName
      } catch {
        return null
      }
    })(),
    settledAt: null
  }
  void entry.promise.then(() => {
    entry.settledAt = now()
  })
  cachedMagicDns = entry
  return entry.promise
}

/**
 * Discovers all reachable pairing addresses in priority order for multi-address QR codes:
 * LAN addresses first, then Tailscale IPv4 / MagicDNS / IPv6, then other tunnels.
 * If an explicit `explicitAddress` was picked, it leads the list while preserving fallbacks.
 */
export async function discoverPairingOfferAddresses(
  listenerHost: string,
  options: {
    explicitAddress?: string | null
    lookup?: DefaultRouteInterfaceLookup
    readInterfaces?: () => Promise<NetworkInterface[]>
    readMagicDnsName?: TailscaleMagicDnsLookup
    maxAddresses?: number
  } = {}
): Promise<string[]> {
  const maxAddresses = options.maxAddresses ?? 8
  const pinned = pinnedListenerAddress(listenerHost)
  const ordered: string[] = []
  const seen = new Set<string>()
  const push = (address: string | null | undefined): void => {
    const trimmed = address?.trim()
    if (!trimmed || ordered.length >= maxAddresses) {
      return
    }
    const key = trimmed.toLowerCase()
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    ordered.push(trimmed)
  }

  push(options.explicitAddress)
  if (pinned !== undefined) {
    push(pinned)
    return ordered
  }

  const interfaces = await (
    options.readInterfaces ??
    (() =>
      getPairingNetworkInterfaces(
        listenerHost,
        options.lookup ?? getWindowsDefaultRouteInterfaceNames
      ))
  )()
  const lanAddresses: string[] = []
  const tailscaleIpv4: string[] = []
  const tailscaleIpv6: string[] = []
  const otherTunnels: string[] = []

  for (const iface of interfaces) {
    if (isVirtualBridgeInterface(iface.name, iface.hasDefaultRoute)) {
      continue
    }
    if (iface.tailscale) {
      if (iface.address.includes(':')) {
        tailscaleIpv6.push(iface.address)
      } else {
        tailscaleIpv4.push(iface.address)
      }
    } else if (iface.tunnel) {
      otherTunnels.push(iface.address)
    } else {
      lanAddresses.push(iface.address)
    }
  }

  for (const address of lanAddresses) {
    push(address)
  }
  for (const address of tailscaleIpv4) {
    push(address)
  }
  if (tailscaleIpv4.length > 0 || tailscaleIpv6.length > 0) {
    const magicDns = await (options.readMagicDnsName ?? readCachedTailscaleMagicDnsName)().catch(
      () => null
    )
    push(magicDns)
  }
  for (const address of tailscaleIpv6) {
    push(address)
  }
  for (const address of otherTunnels) {
    push(address)
  }
  return ordered
}
