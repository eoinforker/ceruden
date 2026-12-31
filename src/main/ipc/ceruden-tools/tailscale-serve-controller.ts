// Clean-room MIT controller managing a single desktop Tailscale Serve lifecycle.

import type {
  CerudenTailscaleStartArgs,
  CerudenTailscaleStatus,
  CerudenTailscaleStopResult
} from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import {
  DEFAULT_TAILSCALE_SERVE_PORT,
  findTailscaleBinary,
  getTailscaleStatus,
  manageTailscaleServe,
  type TailscaleServeHandle
} from '../../tailscale-serve/tailscale-serve'
import { isValidPort, validateTailscaleLocalHost } from '../../tailscale-serve/serve-address'

export const DEFAULT_TAILSCALE_LOCAL_PORT = 6768
const DEFAULT_TARGET_HOST = '127.0.0.1'

export type TailscaleServeControllerDeps = {
  readonly findBinary?: typeof findTailscaleBinary
  readonly getDaemonStatus?: typeof getTailscaleStatus
  readonly manageServe?: typeof manageTailscaleServe
  readonly getDefaultPort?: () => number
}

export type TailscaleServeController = {
  getStatus(): Promise<CerudenTailscaleStatus>
  start(args?: CerudenTailscaleStartArgs): Promise<CerudenTailscaleStatus>
  stop(): Promise<CerudenTailscaleStopResult>
  dispose(): Promise<void>
}

function resolveDefaultPort(getDefaultPort?: () => number): number {
  const candidate = getDefaultPort?.()
  return isValidPort(candidate) ? candidate : DEFAULT_TAILSCALE_LOCAL_PORT
}

export function createTailscaleServeController(
  deps: TailscaleServeControllerDeps = {}
): TailscaleServeController {
  const findBinary = deps.findBinary ?? findTailscaleBinary
  const getDaemonStatus = deps.getDaemonStatus ?? getTailscaleStatus
  const manageServe = deps.manageServe ?? manageTailscaleServe

  let activeHandle: TailscaleServeHandle | null = null
  let disposed = false
  let queue: Promise<void> = Promise.resolve()

  const serialize = <T>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(task, task)
    queue = next.then(
      () => undefined,
      () => undefined
    )
    return next
  }

  const readStatus = async (overrideError?: string): Promise<CerudenTailscaleStatus> => {
    const defaultPort = resolveDefaultPort(deps.getDefaultPort)
    const binary = await findBinary()
    if (binary === null) {
      return {
        state: 'not-installed',
        binaryFound: false,
        daemonRunning: false,
        serving: false,
        httpsServeEnabled: null,
        magicDnsName: null,
        tailnetIpv4Addresses: [],
        httpsUrl: null,
        localHost: null,
        localPort: null,
        servePort: null,
        defaultPort,
        ...(overrideError ? { error: overrideError } : {})
      }
    }

    const daemon = await getDaemonStatus({ binary })
    if (!daemon.ok) {
      const stoppedDiag =
        daemon.error.diagnostic === 'not-running' || daemon.error.diagnostic === 'not-logged-in'
      return {
        state: overrideError ? 'error' : stoppedDiag ? 'stopped' : 'error',
        binaryFound: true,
        daemonRunning: false,
        serving: activeHandle !== null,
        httpsServeEnabled: null,
        magicDnsName: null,
        tailnetIpv4Addresses: [],
        httpsUrl: activeHandle?.httpsUrl ?? null,
        localHost: activeHandle?.localHost ?? null,
        localPort: activeHandle?.localPort ?? null,
        servePort: activeHandle?.servePort ?? null,
        defaultPort,
        error: overrideError ?? daemon.error.message
      }
    }

    const serving = activeHandle !== null
    const state = overrideError ? 'error' : serving ? 'connected' : 'stopped'
    return {
      state,
      binaryFound: true,
      daemonRunning: daemon.value.running === true,
      serving,
      httpsServeEnabled: daemon.value.httpsServeEnabled,
      magicDnsName: daemon.value.magicDnsName,
      tailnetIpv4Addresses: daemon.value.tailnetIpv4Addresses,
      httpsUrl: activeHandle?.httpsUrl ?? null,
      localHost: activeHandle?.localHost ?? null,
      localPort: activeHandle?.localPort ?? null,
      servePort: activeHandle?.servePort ?? null,
      defaultPort,
      ...(overrideError ? { error: overrideError } : {})
    }
  }

  const stopActiveHandle = async (): Promise<{ stopped: boolean; error?: string }> => {
    const current = activeHandle
    if (!current) {
      return { stopped: false }
    }
    activeHandle = null
    try {
      const result = await current.stop()
      if (!result.ok) {
        return { stopped: false, error: result.error.message }
      }
      return { stopped: result.value }
    } catch (error) {
      return {
        stopped: false,
        error: error instanceof Error ? error.message : 'Failed to stop Tailscale Serve.'
      }
    }
  }

  return {
    getStatus: () => readStatus(),

    start: (args = {}) =>
      serialize(async () => {
        if (disposed) {
          throw new Error('Tailscale Serve controller has been disposed.')
        }
        const localPort =
          args.port === undefined ? resolveDefaultPort(deps.getDefaultPort) : args.port
        if (!isValidPort(localPort)) {
          throw new RangeError('Tailscale Serve port must be an integer between 1 and 65535.')
        }
        const servePort =
          args.servePort === undefined ? DEFAULT_TAILSCALE_SERVE_PORT : args.servePort
        if (!isValidPort(servePort)) {
          throw new RangeError('Tailscale Serve HTTPS port must be an integer between 1 and 65535.')
        }
        const rawHost = args.targetHost ?? DEFAULT_TARGET_HOST
        const localHost = validateTailscaleLocalHost(rawHost, localPort, false)
        if (localHost === null) {
          throw new Error('Tailscale Serve targetHost must be a loopback address.')
        }

        const binary = await findBinary()
        if (binary === null) {
          return readStatus(
            'Tailscale CLI not found. Install Tailscale to enable private Tailnet phone access.'
          )
        }

        if (
          activeHandle &&
          activeHandle.localPort === localPort &&
          activeHandle.localHost === localHost &&
          activeHandle.servePort === servePort
        ) {
          return readStatus()
        }

        if (activeHandle) {
          await stopActiveHandle()
        }

        const published = await manageServe({
          binary,
          localPort,
          localHost,
          servePort,
          allowNonLoopback: false
        })
        if (!published.ok) {
          return readStatus(published.error.message)
        }
        if (disposed) {
          await published.value.stop().catch(() => undefined)
          return readStatus()
        }
        activeHandle = published.value
        return readStatus()
      }),

    stop: () =>
      serialize(async () => {
        const result = await stopActiveHandle()
        const status = await readStatus(result.error)
        return { stopped: result.stopped, status }
      }),

    dispose: () =>
      serialize(async () => {
        disposed = true
        await stopActiveHandle()
      })
  }
}
