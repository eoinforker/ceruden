// Adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.

import * as net from 'node:net'
import { isLoopbackAddress } from '../../shared/network/loopback-address'
import {
  asRecord,
  runTailscaleCommand,
  TAILSCALE_SERVE_TIMEOUT_MS,
  type TailscaleCommandOptions,
  type TailscaleResult
} from './cli-runner'
import {
  buildTailscaleHttpsBaseUrl,
  DEFAULT_TAILSCALE_SERVE_PORT,
  isValidPort,
  normalizeHost,
  reachesHost,
  tryBuildTailscaleHttpsBaseUrl,
  validateTailscaleLocalHost
} from './serve-address'

export {
  buildTailscaleHttpsBaseUrl,
  DEFAULT_TAILSCALE_SERVE_PORT,
  isValidPort,
  normalizeHost,
  tryBuildTailscaleHttpsBaseUrl,
  validateTailscaleLocalHost
}

const LISTENER_PROBE_TIMEOUT_MS = 300

export type TailscaleServeRootHolder =
  | { readonly ours: true; readonly host?: string; readonly ambiguous?: boolean }
  | { readonly ours: false; readonly loopback?: { readonly host: string; readonly port: number } }

export type TailscaleServeRootState = 'none' | 'ours' | 'dead' | 'other'

export type TailscaleTarget = {
  readonly host: string
  readonly port: number
}

type DialedProxy = {
  readonly scheme: string
  readonly host: string
  readonly port: number
  readonly isRootPath: boolean
  readonly hasUserinfo: boolean
}

function expandProxy(proxy: string): string {
  const trimmed = proxy.trim()
  if (/^\d+$/.test(trimmed)) {
    return `http://127.0.0.1:${trimmed}`
  }
  return /^(?:https?(?:\+insecure)?:\/\/|tcp:\/\/|unix:)/i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`
}

function dialedHostPort(url: string): DialedProxy | null {
  const match =
    /^(https?(?:\+insecure)?|tcp):\/\/([^@/?#]*@)?(\[[^\]]*\]|[^/?#:]*)(?::(\d*))?([^#]*)/i.exec(
      url
    )
  if (!match) {
    return null
  }
  const scheme = (match[1] ?? '').toLowerCase()
  const hasUserinfo = match[2] !== undefined
  const host = match[3] ?? ''
  const rawPort = match[4]
  if (rawPort !== undefined && (rawPort.length === 0 || rawPort.startsWith('0'))) {
    return null
  }
  const port =
    rawPort !== undefined
      ? Number(rawPort)
      : scheme.startsWith('https')
        ? 443
        : scheme.startsWith('http')
          ? 80
          : Number.NaN
  if (!isValidPort(port)) {
    return null
  }
  const rest = match[5] ?? ''
  if (rest.length > 0 && !rest.startsWith('/') && !rest.startsWith('?')) {
    return null
  }
  const isRootPath = (rest === '' || rest === '/') && !url.includes('#')
  return { scheme, host, port, isRootPath, hasUserinfo }
}

export function parseTailscaleServeRootHolders(
  rawJson: string,
  servePort: number,
  target: TailscaleTarget
): readonly TailscaleServeRootHolder[] | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return null
  }
  if (parsed === null) {
    return []
  }
  const config = asRecord(parsed)
  if (!config) {
    return null
  }
  const bindHost = normalizeHost(target.host)
  const holders: TailscaleServeRootHolder[] = []
  const tcpEntry = asRecord(asRecord(config.TCP)?.[String(servePort)])
  if (typeof tcpEntry?.TCPForward === 'string' && tcpEntry.TCPForward.trim().length > 0) {
    holders.push({ ours: false })
  }
  const web = asRecord(config.Web)
  for (const [hostPort, rawSite] of Object.entries(web ?? {})) {
    const sep = hostPort.lastIndexOf(':')
    const portPart = sep > 0 ? hostPort.slice(sep + 1) : ''
    if (!/^\d+$/.test(portPart) || Number(portPart) !== servePort) {
      continue
    }
    const root = asRecord(asRecord(asRecord(rawSite)?.Handlers)?.['/'])
    if (!root) {
      continue
    }
    if (typeof root.Proxy !== 'string') {
      holders.push({ ours: false })
      continue
    }
    const dialed = dialedHostPort(expandProxy(root.Proxy))
    const normalizedDialedHost = dialed ? normalizeHost(dialed.host) : ''
    const isHttpRoot =
      dialed !== null && dialed.scheme === 'http' && dialed.isRootPath && !dialed.hasUserinfo
    const reach =
      isHttpRoot && dialed.port === target.port ? reachesHost(dialed.host, bindHost) : undefined
    if (reach !== undefined) {
      const siteHost = hostPort.slice(0, sep).trim().replace(/\.+$/, '')
      holders.push({
        ours: true,
        ...(siteHost.length > 0 ? { host: siteHost } : {}),
        ...(reach === 'either' ? { ambiguous: true } : {})
      })
    } else if (
      dialed &&
      normalizedDialedHost.length > 0 &&
      isLoopbackAddress(normalizedDialedHost)
    ) {
      holders.push({
        ours: false,
        loopback: { host: normalizedDialedHost, port: dialed.port }
      })
    } else {
      holders.push({ ours: false })
    }
  }
  return holders
}

function defaultHasListenerOnHost(port: number, host: string): Promise<boolean> {
  if (!isValidPort(port) || host.length === 0) {
    return Promise.resolve(false)
  }
  return new Promise<boolean>((resolve) => {
    let socket: net.Socket
    try {
      socket = net.createConnection({ port, host })
    } catch {
      resolve(false)
      return
    }
    let settled = false
    const done = (live: boolean): void => {
      if (!settled) {
        settled = true
        socket.destroy()
        resolve(live)
      }
    }
    socket.setTimeout(LISTENER_PROBE_TIMEOUT_MS, () => done(false))
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
  })
}

export async function checkTailscaleServeRootHolder(
  servePort: number,
  target: TailscaleTarget,
  options: TailscaleCommandOptions & {
    readonly hasListenerOnHost?: (port: number, host: string) => Promise<boolean>
  } = {}
): Promise<TailscaleResult<TailscaleServeRootState>> {
  const out = await runTailscaleCommand(
    'serve',
    ['serve', 'status', '--json'],
    TAILSCALE_SERVE_TIMEOUT_MS,
    options
  )
  if (!out.ok) {
    return out
  }
  const holders = parseTailscaleServeRootHolders(out.value, servePort, target)
  if (holders === null) {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Failed to decode tailscale serve status JSON.' }
    }
  }
  if (holders.length === 0) {
    return { ok: true, value: 'none' }
  }
  const others = holders.filter(
    (holder): holder is Extract<TailscaleServeRootHolder, { ours: false }> => !holder.ours
  )
  if (others.length === 0) {
    return { ok: true, value: 'ours' }
  }
  const probe = options.hasListenerOnHost ?? defaultHasListenerOnHost
  const live = await Promise.all(
    others.map(
      async (holder) =>
        holder.loopback === undefined || (await probe(holder.loopback.port, holder.loopback.host))
    )
  )
  if (live.includes(true)) {
    return { ok: true, value: 'other' }
  }
  return { ok: true, value: holders.some((holder) => holder.ours) ? 'ours' : 'dead' }
}
