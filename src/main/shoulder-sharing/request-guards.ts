// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type * as http from 'node:http'
import { isIP } from 'node:net'
import { isLoopbackBindHost } from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-bind-address'
import { decodeSegment } from './http-codec'

const IPV6_HOST_RE = /^\[([0-9a-fA-F:]+)\](?::(\d{1,5}))?$/
const PLAIN_HOST_RE = /^([A-Za-z0-9.-]+)(?::(\d{1,5}))?$/
const FORBIDDEN_HOST_CHARS = new Set(['/', '\\', '@', '?', '#', ',', '%', ' ', '\t'])

export type ParsedHost = {
  readonly host: string
  readonly port: number | null
}

export type ParsedRequestTarget = {
  readonly pathname: string
  readonly query: string
}

export type HostAllowlist = {
  matches(candidate: ParsedHost): boolean
}

export function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

function parsePortString(raw: string | undefined): number | null {
  if (raw === undefined) {
    return null
  }
  if (raw.length === 0 || (raw.length > 1 && raw.startsWith('0'))) {
    return Number.NaN
  }
  const value = Number(raw)
  return Number.isInteger(value) && value >= 1 && value <= 65_535 ? value : Number.NaN
}

function canonicalizeHost(rawHost: string): string {
  let value = rawHost.toLowerCase().replace(/\.+$/, '')
  if (value.includes(':') && URL.canParse(`http://[${value}]`)) {
    value = new URL(`http://[${value}]`).hostname.replace(/^\[|\]$/g, '')
  }
  return value
}

export function parseHostHeader(raw: string): ParsedHost | null {
  if (raw.length === 0 || hasControlChars(raw)) {
    return null
  }
  for (let i = 0; i < raw.length; i++) {
    if (FORBIDDEN_HOST_CHARS.has(raw[i]!)) {
      return null
    }
  }
  if (raw.startsWith('[')) {
    const match = IPV6_HOST_RE.exec(raw)
    if (!match) {
      return null
    }
    const inner = match[1]!
    const port = parsePortString(match[2])
    if (isIP(inner) !== 6 || Number.isNaN(port)) {
      return null
    }
    return { host: canonicalizeHost(inner), port }
  }
  const match = PLAIN_HOST_RE.exec(raw)
  if (!match) {
    return null
  }
  const rawName = match[1]!
  const port = parsePortString(match[2])
  if (rawName.includes('..') || rawName.startsWith('.') || Number.isNaN(port)) {
    return null
  }
  const host = canonicalizeHost(rawName)
  return host.length > 0 ? { host, port } : null
}

function matchesPort(expected: number, actual: number | null): boolean {
  return actual === expected || (actual === null && expected === 80)
}

export function createHostAllowlist(
  configuredHost: string,
  boundHost: string,
  boundPort: number,
  allowedHosts?: readonly string[]
): HostAllowlist {
  const exactBound = new Set<string>()
  const addBound = (host: string): void => {
    const normalized = canonicalizeHost(host)
    if (normalized.length > 0 && normalized !== '0.0.0.0' && normalized !== '::') {
      exactBound.add(normalized)
    }
  }
  addBound(configuredHost)
  addBound(boundHost)
  const lowerConfigured = configuredHost.toLowerCase()
  if (lowerConfigured === 'localhost' || boundHost === '0.0.0.0' || boundHost === '::') {
    exactBound.add('localhost')
    exactBound.add('127.0.0.1')
    exactBound.add('::1')
  } else if (isLoopbackBindHost(boundHost)) {
    exactBound.add('localhost')
  }

  const extra: ParsedHost[] = []
  for (const entry of allowedHosts ?? []) {
    const parsed = parseHostHeader(entry.trim())
    if (!parsed) {
      throw new RangeError(`Invalid allowedHosts entry: "${entry}"`)
    }
    extra.push(parsed)
  }

  return {
    matches(candidate: ParsedHost): boolean {
      if (exactBound.has(candidate.host) && matchesPort(boundPort, candidate.port)) {
        return true
      }
      for (const entry of extra) {
        if (entry.host !== candidate.host) {
          continue
        }
        if (entry.port === null || entry.port === candidate.port) {
          return true
        }
      }
      return false
    }
  }
}

export function validateRequestHost(
  allowlist: HostAllowlist,
  req: http.IncomingMessage
):
  | { readonly ok: true; readonly host: ParsedHost }
  | { readonly ok: false; readonly status: 400 | 403; readonly error: string } {
  const rawHost = req.headers.host
  if (typeof rawHost !== 'string') {
    return { ok: false, status: 400, error: 'Missing Host header' }
  }
  const parsed = parseHostHeader(rawHost)
  if (!parsed) {
    return { ok: false, status: 400, error: 'Invalid Host header' }
  }
  if (!allowlist.matches(parsed)) {
    return { ok: false, status: 403, error: 'Host not allowed' }
  }
  return { ok: true, host: parsed }
}

export function validateSameOriginMutation(
  req: http.IncomingMessage,
  requestHost: ParsedHost
): { readonly ok: true } | { readonly ok: false; readonly error: string } {
  const rawFetchSite = req.headers['sec-fetch-site']
  if (typeof rawFetchSite === 'string') {
    const site = rawFetchSite.trim().toLowerCase()
    if (site !== 'same-origin' && site !== 'none') {
      return { ok: false, error: 'Cross-site request rejected' }
    }
  }
  const rawOrigin = req.headers.origin
  if (typeof rawOrigin === 'string') {
    const trimmed = rawOrigin.trim()
    if (trimmed === 'null') {
      return { ok: false, error: 'Cross-origin request rejected' }
    }
    let parsed: URL
    try {
      parsed = new URL(trimmed)
    } catch {
      return { ok: false, error: 'Invalid Origin header' }
    }
    if (
      (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.pathname !== '/' ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0
    ) {
      return { ok: false, error: 'Invalid Origin header' }
    }
    const defaultPort = parsed.protocol === 'https:' ? 443 : 80
    const originHost = canonicalizeHost(parsed.hostname.replace(/^\[|\]$/g, ''))
    const originPort = parsed.port.length > 0 ? Number(parsed.port) : defaultPort
    const expectedPort = requestHost.port ?? defaultPort
    if (originHost !== requestHost.host || originPort !== expectedPort) {
      return { ok: false, error: 'Cross-origin request rejected' }
    }
  }
  return { ok: true }
}

export function isJsonContentType(req: http.IncomingMessage): boolean {
  const raw = req.headers['content-type']
  if (typeof raw !== 'string') {
    return false
  }
  const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  return mediaType === 'application/json'
}

export function parseOriginFormUrl(rawUrl: string | undefined): ParsedRequestTarget | null {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/')) {
    return null
  }
  if (rawUrl.startsWith('//') || rawUrl.startsWith('/\\') || hasControlChars(rawUrl)) {
    return null
  }
  if (rawUrl.includes('\\') || rawUrl.includes('#')) {
    return null
  }
  const qIdx = rawUrl.indexOf('?')
  const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx)
  const query = qIdx === -1 ? '' : rawUrl.slice(qIdx + 1)
  if (/%00/i.test(pathname)) {
    return null
  }
  for (const segment of pathname.slice(1).split('/')) {
    if (segment === '.' || segment === '..') {
      return null
    }
    const decoded = decodeSegment(segment)
    if (decoded === '.' || decoded === '..') {
      return null
    }
  }
  return { pathname, query }
}
