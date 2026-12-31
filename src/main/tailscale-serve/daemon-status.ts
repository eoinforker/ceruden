// Adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.

import { isTailnetIPv4Address } from '../../shared/network/tailnet-address'
import {
  asRecord,
  runTailscaleCommand,
  TAILSCALE_STATUS_TIMEOUT_MS,
  type TailscaleCommandOptions,
  type TailscaleResult
} from './cli-runner'

const CANONICAL_IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/

export type TailscaleStatus = {
  readonly running: boolean | null
  readonly backendState: string | null
  readonly magicDnsName: string | null
  readonly tailnetIpv4Addresses: readonly string[]
  readonly httpsServeEnabled: boolean | null
}

export type TailscalePrefs = {
  readonly runSsh: boolean
  readonly wantRunning: boolean
  readonly sshEnabled: boolean
}

function normalizeTailnetIpv4(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim().toLowerCase()
  const candidate = trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed
  return CANONICAL_IPV4_RE.test(candidate) && isTailnetIPv4Address(candidate) ? candidate : null
}

export function normalizeDnsKey(value: string | undefined | null): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const normalized = value.trim().toLowerCase().replace(/\.+$/, '')
  return normalized.length > 0 ? normalized : null
}

export function parseTailscaleStatus(rawJson: string): TailscaleResult<TailscaleStatus> {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Failed to decode tailscale status JSON.' }
    }
  }
  const root = asRecord(parsed)
  if (!root) {
    return { ok: false, error: { kind: 'parse', message: 'Invalid tailscale status JSON object.' } }
  }
  const self = asRecord(root.Self)
  const rawDns = typeof self?.DNSName === 'string' ? self.DNSName.trim().replace(/\.+$/, '') : ''
  const rawIps = Array.isArray(self?.TailscaleIPs) ? self.TailscaleIPs : []
  const tailnetIpv4Addresses: string[] = []
  for (const ip of rawIps) {
    const normalized = normalizeTailnetIpv4(ip)
    if (normalized !== null) {
      tailnetIpv4Addresses.push(normalized)
    }
  }
  const capMap = asRecord(self?.CapMap)
  const httpsCap = capMap && Object.hasOwn(capMap, 'https') ? capMap.https : undefined
  const backendState = typeof root.BackendState === 'string' ? root.BackendState : null
  return {
    ok: true,
    value: {
      running: backendState === null ? null : backendState === 'Running',
      backendState,
      magicDnsName: rawDns.length > 0 ? rawDns : null,
      tailnetIpv4Addresses,
      httpsServeEnabled: capMap ? httpsCap === true || Array.isArray(httpsCap) : null
    }
  }
}

export async function getTailscaleStatus(
  options: TailscaleCommandOptions = {}
): Promise<TailscaleResult<TailscaleStatus>> {
  const out = await runTailscaleCommand(
    'status',
    ['status', '--json'],
    TAILSCALE_STATUS_TIMEOUT_MS,
    options
  )
  return out.ok ? parseTailscaleStatus(out.value) : out
}

export function parseTailscalePrefs(rawJson: string): TailscaleResult<TailscalePrefs> {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return {
      ok: false,
      error: { kind: 'parse', message: 'Failed to decode tailscale prefs JSON.' }
    }
  }
  const root = asRecord(parsed)
  if (!root) {
    return { ok: false, error: { kind: 'parse', message: 'Invalid tailscale prefs JSON object.' } }
  }
  const runSsh = root.RunSSH === true
  const wantRunning = root.WantRunning === true
  return { ok: true, value: { runSsh, wantRunning, sshEnabled: runSsh && wantRunning } }
}

export async function getTailscalePrefs(
  options: TailscaleCommandOptions = {}
): Promise<TailscaleResult<TailscalePrefs>> {
  const out = await runTailscaleCommand(
    'debug',
    ['debug', 'prefs'],
    TAILSCALE_STATUS_TIMEOUT_MS,
    options
  )
  return out.ok ? parseTailscalePrefs(out.value) : out
}
