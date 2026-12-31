// Validates Official MCP Registry remote URLs before listing or installing so a registry entry
// cannot redirect host requests into loopback, link-local, or private network addresses.
import { isIP } from 'node:net'
import {
  abortSignalReason,
  throwIfSignalAborted,
  waitForPromiseWithSignal
} from '../../shared/concurrency/abort-signal-reason'
import { resolveEnvProxyForUrl } from '../../shared/network/websocket/env-proxy-websocket-agent'
import {
  hostAddresses,
  systemAddressLookup,
  type AddressLookup
} from '../bots/tool-oauth/oauth-endpoint-address'
import { getMainHttpClient } from '../network/http-client'
import { isPublicIpAddress } from '../network/public-ip-address'
import {
  coalescedProxySessionReadiness,
  coalescedResolveProxy
} from '../network/system-proxy-lookup-cache'
import { parseSystemProxyRule } from '../network/system-proxy-pac-rules'

const MAX_REGISTRY_URL_LENGTH = 2048
const DNS_LOOKUP_TIMEOUT_MS = 10_000
const PRIVATE_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.home.arpa',
  '.localdomain'
] as const
const PRIVATE_EXACT_HOSTS = new Set(['localhost', 'local', 'internal', 'home.arpa', 'localdomain'])

export type RegistryDnsGuardOptions = {
  signal?: AbortSignal
  timeoutMs?: number
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

/** Extracts the raw authority portion of an `https://` URL before any path, query, or fragment. */
function rawHttpsAuthority(value: string): string | null {
  const match = /^https:\/\/([^/?#\\]*)/i.exec(value)
  return match ? match[1] : null
}

/**
 * Normalizes and validates a registry remote URL syntactically: HTTPS only, no embedded userinfo,
 * no control characters or `{template}` placeholders, no empty dot-labels, no local/private
 * suffixes, and no non-public IP literals. Returns null when rejected.
 */
export function validateRegistryRemoteUrl(raw: string): string | null {
  const trimmed = raw.trim()
  if (
    trimmed.length === 0 ||
    trimmed.length > MAX_REGISTRY_URL_LENGTH ||
    hasControlChars(raw) ||
    /[{}<>\\\s]/.test(trimmed)
  ) {
    return null
  }
  const authority = rawHttpsAuthority(trimmed)
  if (!authority || authority.includes('@')) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return null
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.port === '0' ||
    !parsed.hostname
  ) {
    return null
  }
  const stripped = parsed.hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1')
  if (stripped.startsWith('.') || stripped.includes('..')) {
    return null
  }
  const normalizedHost = stripped.replace(/\.$/, '')
  if (!normalizedHost) {
    return null
  }
  if (isIP(normalizedHost) !== 0) {
    return isPublicIpAddress(normalizedHost) ? parsed.href : null
  }
  if (
    !normalizedHost.includes('.') ||
    PRIVATE_EXACT_HOSTS.has(normalizedHost) ||
    PRIVATE_HOST_SUFFIXES.some((suffix) => normalizedHost.endsWith(suffix))
  ) {
    return null
  }
  return parsed.href
}

async function isProxiedByClient(url: URL): Promise<boolean> {
  try {
    const proxySession = getMainHttpClient().proxySession()
    if (!proxySession) {
      return resolveEnvProxyForUrl(url) !== null
    }
    const readiness = coalescedProxySessionReadiness(proxySession)
    if (readiness !== true && !(await readiness)) {
      return false
    }
    const parsed = parseSystemProxyRule(await coalescedResolveProxy(proxySession, url.href))
    return (
      !parsed.directFirst &&
      !parsed.hasDirectFallback &&
      (parsed.proxies.length > 0 || parsed.hasUnsupportedProxy)
    )
  } catch {
    return false
  }
}

/**
 * Ensures a registry-sourced remote URL is a valid public HTTPS endpoint whose resolved DNS
 * addresses are all public IPs (skipping local DNS when routed strictly through a proxy).
 */
export async function assertRegistryRemoteUrlAllowed(
  rawUrl: string,
  resolve: AddressLookup = systemAddressLookup,
  options: RegistryDnsGuardOptions = {}
): Promise<string> {
  throwIfSignalAborted(options.signal)
  const validated = validateRegistryRemoteUrl(rawUrl)
  if (!validated) {
    throw new Error('Registry server URL must be a public HTTPS address without credentials.')
  }
  const parsed = new URL(validated)
  const deadline = AbortSignal.timeout(options.timeoutMs ?? DNS_LOOKUP_TIMEOUT_MS)
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline
  let addresses: readonly string[]
  try {
    // Proxied hostnames cannot always resolve locally; syntactic checks above already rejected
    // private IP literals and local/private hostnames.
    if (
      resolve === systemAddressLookup &&
      (await waitForPromiseWithSignal(isProxiedByClient(parsed), signal))
    ) {
      return validated
    }
    addresses = await waitForPromiseWithSignal(hostAddresses(parsed, resolve), signal)
  } catch {
    if (options.signal?.aborted) {
      throw abortSignalReason(options.signal)
    }
    if (deadline.aborted) {
      throw new Error('Timed out while resolving the registry server address.')
    }
    throw new Error('Could not resolve the registry server address.')
  }
  if (addresses.length === 0 || !addresses.every(isPublicIpAddress)) {
    throw new Error('Registry server address must resolve only to public IP addresses.')
  }
  return validated
}

/** Checks every remote server in a pending `mcpServers.add` batch marked `fromRegistry`. */
export async function assertRegistryInstallTargetsAllowed(
  targets: readonly ({ url: string } | { command: string })[],
  resolve: AddressLookup = systemAddressLookup,
  options: RegistryDnsGuardOptions = {}
): Promise<void> {
  for (const target of targets) {
    if ('url' in target) {
      await assertRegistryRemoteUrlAllowed(target.url, resolve, options)
    }
  }
}
