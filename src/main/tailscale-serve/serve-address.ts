// Adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.

import { isIP } from 'node:net'
import { isCanonicalIpv4Loopback } from '../../shared/network/loopback-address'
import { isLoopbackBindHost } from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-bind-address'

export const DEFAULT_TAILSCALE_SERVE_PORT = 443
const UNSAFE_HOST_CHARS = new Set(['/', '\\', '?', '#', '@', '%'])

export function isValidPort(port: unknown): port is number {
  return typeof port === 'number' && Number.isInteger(port) && port >= 1 && port <= 65_535
}

function hasUnsafeHostChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x20 || code === 0x7f || UNSAFE_HOST_CHARS.has(value[i]!)) {
      return true
    }
  }
  return false
}

export function validateTailscaleLocalHost(
  rawHost: string,
  localPort: number,
  allowNonLoopback: boolean
): string | null {
  if (typeof rawHost !== 'string') {
    return null
  }
  const trimmed = rawHost.trim()
  if (trimmed.length === 0 || hasUnsafeHostChars(trimmed)) {
    return null
  }
  let candidate: string
  if (trimmed.startsWith('[') || trimmed.endsWith(']')) {
    if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
      return null
    }
    const inner = trimmed.slice(1, -1)
    if (inner.includes('[') || inner.includes(']') || isIP(inner) !== 6) {
      return null
    }
    candidate = inner
  } else {
    candidate = trimmed
    if (candidate.toLowerCase() !== 'localhost' && isIP(candidate) === 0) {
      return null
    }
  }
  if (!allowNonLoopback && !isLoopbackBindHost(candidate)) {
    return null
  }
  const urlHost = candidate.includes(':') ? `[${candidate}]` : candidate
  try {
    const parsed = new URL(`http://${urlHost}:${localPort}`)
    const expectedPort = localPort === 80 ? '' : String(localPort)
    if (
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.pathname !== '/' ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0 ||
      parsed.port !== expectedPort
    ) {
      return null
    }
  } catch {
    return null
  }
  return candidate.toLowerCase() === 'localhost' ? 'localhost' : candidate
}

export function buildTailscaleHttpsBaseUrl(
  magicDnsName: string,
  servePort = DEFAULT_TAILSCALE_SERVE_PORT
): string {
  if (!isValidPort(servePort)) {
    throw new TypeError(`Invalid Tailscale Serve port: ${String(servePort)}`)
  }
  const cleaned = magicDnsName.trim().replace(/\.+$/, '')
  if (cleaned.length === 0 || hasUnsafeHostChars(cleaned) || /[:[\]]/.test(cleaned)) {
    throw new TypeError(`Invalid Tailscale MagicDNS hostname: "${magicDnsName}"`)
  }
  const url = new URL(`https://${cleaned}`)
  if (
    url.username.length > 0 ||
    url.password.length > 0 ||
    url.pathname !== '/' ||
    url.search.length > 0 ||
    url.hash.length > 0 ||
    url.hostname.length === 0
  ) {
    throw new TypeError(`Invalid Tailscale MagicDNS hostname: "${magicDnsName}"`)
  }
  if (servePort !== DEFAULT_TAILSCALE_SERVE_PORT) {
    url.port = String(servePort)
  }
  url.pathname = '/'
  return url.toString()
}

export function tryBuildTailscaleHttpsBaseUrl(
  magicDnsName: string,
  servePort = DEFAULT_TAILSCALE_SERVE_PORT
): string | null {
  try {
    return buildTailscaleHttpsBaseUrl(magicDnsName, servePort)
  } catch {
    return null
  }
}

export function normalizeHost(hostname: string): string {
  let value = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '')
  if (value.includes(':') && URL.canParse(`http://[${value}]`)) {
    value = new URL(`http://[${value}]`).hostname.replace(/^\[|\]$/g, '')
  }
  const mapped = /^::ffff:([\da-f]{1,4}):([\da-f]{1,4})$/.exec(value)
  if (mapped) {
    const hi = Number.parseInt(mapped[1]!, 16)
    const lo = Number.parseInt(mapped[2]!, 16)
    return `${hi >>> 8}.${hi & 0xff}.${lo >>> 8}.${lo & 0xff}`
  }
  return value.startsWith('::ffff:') ? value.slice(7) : value
}

function isLoopbackCanonical(addr: string): boolean {
  return (
    addr === '127.0.0.1' || addr === '::1' || addr === 'localhost' || isCanonicalIpv4Loopback(addr)
  )
}

export function reachesHost(hostname: string, bindHost: string): 'exact' | 'either' | undefined {
  const addr = normalizeHost(hostname)
  if (addr.length === 0) {
    return undefined
  }
  if (addr === 'localhost') {
    if (bindHost === 'localhost') {
      return 'exact'
    }
    return isLoopbackCanonical(bindHost) ? 'either' : undefined
  }
  if (addr === '::') {
    return isLoopbackCanonical(bindHost) ? 'either' : undefined
  }
  if (addr === '0.0.0.0') {
    return bindHost === '127.0.0.1' ? 'exact' : undefined
  }
  return addr === bindHost ? 'exact' : undefined
}
