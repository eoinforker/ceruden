// Adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.

import {
  classifyTailscaleStderr,
  findTailscaleBinary,
  redactTailscaleStderr,
  runTailscaleCommand,
  TAILSCALE_SERVE_TIMEOUT_MS,
  type TailscaleBinaryOptions,
  type TailscaleCommandOptions,
  type TailscaleError,
  type TailscaleErrorKind,
  type TailscaleResult,
  type TailscaleRunner,
  type TailscaleStderrDiagnostic
} from './cli-runner'
import {
  getTailscalePrefs,
  getTailscaleStatus,
  normalizeDnsKey,
  parseTailscalePrefs,
  parseTailscaleStatus,
  type TailscalePrefs,
  type TailscaleStatus
} from './daemon-status'
import {
  buildTailscaleHttpsBaseUrl,
  DEFAULT_TAILSCALE_SERVE_PORT,
  isValidPort,
  tryBuildTailscaleHttpsBaseUrl,
  validateTailscaleLocalHost
} from './serve-address'
import {
  checkTailscaleServeRootHolder,
  parseTailscaleServeRootHolders,
  type TailscaleServeRootHolder,
  type TailscaleServeRootState,
  type TailscaleTarget
} from './serve-routes'

export {
  buildTailscaleHttpsBaseUrl,
  checkTailscaleServeRootHolder,
  classifyTailscaleStderr,
  DEFAULT_TAILSCALE_SERVE_PORT,
  findTailscaleBinary,
  getTailscalePrefs,
  getTailscaleStatus,
  parseTailscalePrefs,
  parseTailscaleServeRootHolders,
  parseTailscaleStatus,
  redactTailscaleStderr,
  type TailscaleBinaryOptions,
  type TailscaleCommandOptions,
  type TailscaleError,
  type TailscaleErrorKind,
  type TailscalePrefs,
  type TailscaleResult,
  type TailscaleRunner,
  type TailscaleServeRootHolder,
  type TailscaleServeRootState,
  type TailscaleStatus,
  type TailscaleStderrDiagnostic,
  type TailscaleTarget
}

export type ManageTailscaleServeOptions = TailscaleCommandOptions & {
  readonly localPort: number
  readonly servePort?: number
  readonly localHost?: string
  readonly allowNonLoopback?: boolean
  readonly hasListenerOnHost?: (port: number, host: string) => Promise<boolean>
}

export type TailscaleServeHandle = {
  readonly servePort: number
  readonly localHost: string
  readonly localPort: number
  readonly httpsUrl: string | null
  readonly alreadyPublished: boolean
  stop(): Promise<TailscaleResult<boolean>>
}

function createStopHandler(
  servePort: number,
  target: TailscaleTarget,
  options: TailscaleCommandOptions
): () => Promise<TailscaleResult<boolean>> {
  let stopped = false
  let stopPromise: Promise<TailscaleResult<boolean>> | null = null

  const runStop = async (): Promise<TailscaleResult<boolean>> => {
    const [serveOut, statusOut] = await Promise.all([
      runTailscaleCommand(
        'serve',
        ['serve', 'status', '--json'],
        TAILSCALE_SERVE_TIMEOUT_MS,
        options
      ),
      getTailscaleStatus(options)
    ])
    if (!serveOut.ok) {
      return serveOut
    }
    if (!statusOut.ok) {
      return statusOut
    }
    const holders = parseTailscaleServeRootHolders(serveOut.value, servePort, target)
    if (holders === null) {
      return {
        ok: false,
        error: { kind: 'parse', message: 'Failed to decode tailscale serve status JSON.' }
      }
    }
    const currentDns = normalizeDnsKey(statusOut.value.magicDnsName)
    const stillOurs = holders.some(
      (entry) =>
        entry.ours &&
        entry.ambiguous !== true &&
        (currentDns !== null
          ? normalizeDnsKey(entry.host) === currentDns
          : normalizeDnsKey(entry.host) === null)
    )
    if (!stillOurs) {
      stopped = true
      return { ok: true, value: false }
    }
    const off = await runTailscaleCommand(
      'serve',
      ['serve', `--https=${servePort}`, '--set-path=/', 'off'],
      TAILSCALE_SERVE_TIMEOUT_MS,
      options
    )
    if (!off.ok) {
      return off
    }
    stopped = true
    return { ok: true, value: true }
  }

  return (): Promise<TailscaleResult<boolean>> => {
    if (stopped) {
      return Promise.resolve({ ok: true, value: false })
    }
    if (stopPromise !== null) {
      return stopPromise
    }
    stopPromise = runStop().finally(() => {
      stopPromise = null
    })
    return stopPromise
  }
}

export async function manageTailscaleServe(
  options: ManageTailscaleServeOptions
): Promise<TailscaleResult<TailscaleServeHandle>> {
  const servePort =
    options.servePort === undefined ? DEFAULT_TAILSCALE_SERVE_PORT : options.servePort
  const localHost = isValidPort(options.localPort)
    ? validateTailscaleLocalHost(
        options.localHost ?? '127.0.0.1',
        options.localPort,
        options.allowNonLoopback === true
      )
    : null
  if (!isValidPort(options.localPort) || !isValidPort(servePort) || localHost === null) {
    return {
      ok: false,
      error: { kind: 'invalid-input', message: 'Invalid local host or port for Tailscale Serve.' }
    }
  }
  const target: TailscaleTarget = { host: localHost, port: options.localPort }
  const holder = await checkTailscaleServeRootHolder(servePort, target, options)
  if (!holder.ok) {
    return holder
  }
  if (holder.value === 'other') {
    return {
      ok: false,
      error: {
        kind: 'conflict',
        message: `Tailscale Serve port ${servePort} is held by another live handler.`
      }
    }
  }
  const status = await getTailscaleStatus(options)
  if (holder.value !== 'ours' && status.ok && status.value.httpsServeEnabled === false) {
    return {
      ok: false,
      error: {
        kind: 'https-disabled',
        message: 'Tailscale Serve requires HTTPS to be enabled on the tailnet.'
      }
    }
  }
  const magicDns = status.ok ? status.value.magicDnsName : null
  let httpsUrl: string | null = null
  if (magicDns !== null) {
    httpsUrl = tryBuildTailscaleHttpsBaseUrl(magicDns, servePort)
    if (httpsUrl === null) {
      return {
        ok: false,
        error: { kind: 'parse', message: 'Invalid MagicDNS hostname returned by tailscale status.' }
      }
    }
  }
  const urlHost = localHost.includes(':') ? `[${localHost}]` : localHost
  const publish = await runTailscaleCommand(
    'serve',
    ['serve', '--bg', `--https=${servePort}`, `http://${urlHost}:${options.localPort}`],
    TAILSCALE_SERVE_TIMEOUT_MS,
    options
  )
  const alreadyPublished = holder.value === 'ours'
  if (!publish.ok && !alreadyPublished) {
    return publish
  }
  return {
    ok: true,
    value: {
      servePort,
      localHost,
      localPort: options.localPort,
      httpsUrl,
      alreadyPublished,
      stop: createStopHandler(servePort, target, options)
    }
  }
}
