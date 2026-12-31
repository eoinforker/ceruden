// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import * as http from 'node:http'
import type { AddressInfo } from 'node:net'
import { isLoopbackBindHost } from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-bind-address'
import { closeTargetSafely, formatBaseUrl, sendJson } from './http-codec'
import { dispatchShoulderRequest } from './http-routes'
import { createHostAllowlist, hasControlChars } from './request-guards'
import { createShoulderSessionRegistry } from './session-registry'
import type { ShoulderServerHandle, ShoulderServerOptions } from './types'

export const DEFAULT_SHOULDER_HOST = '127.0.0.1'
export const DEFAULT_SHOULDER_MAX_BODY_BYTES = 256 * 1024
const MAX_ALLOWED_SHOULDER_BODY_BYTES = 16 * 1024 * 1024

function listenServer(server: http.Server, port: number, host: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = (): void => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

export async function createShoulderHttpServer(
  options: ShoulderServerOptions
): Promise<ShoulderServerHandle> {
  const host = (options.host ?? DEFAULT_SHOULDER_HOST).trim()
  const port = options.port ?? 0
  if (
    host.length === 0 ||
    hasControlChars(host) ||
    /\s/.test(host) ||
    (options.allowNonLoopback !== true && (host.includes('%') || !isLoopbackBindHost(host)))
  ) {
    throw new Error(
      `Refusing to bind shoulder share server to non-loopback host "${host}" without allowNonLoopback: true`
    )
  }
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new RangeError('port must be an integer between 0 and 65535')
  }
  const rawMaxBody = options.maxBodyBytes ?? DEFAULT_SHOULDER_MAX_BODY_BYTES
  if (
    !Number.isFinite(rawMaxBody) ||
    rawMaxBody < 1 ||
    rawMaxBody > MAX_ALLOWED_SHOULDER_BODY_BYTES
  ) {
    throw new RangeError(
      `maxBodyBytes must be a finite number between 1 and ${MAX_ALLOWED_SHOULDER_BODY_BYTES}`
    )
  }
  const maxBodyBytes = Math.floor(rawMaxBody)
  // Validate allowedHosts eagerly before creating resources or binding the socket.
  let hostAllowlist = createHostAllowlist(host, host, port, options.allowedHosts)

  const now = options.now ?? options.registryOptions?.now ?? (() => Date.now())
  const { adapter } = options
  const ownsRegistry = options.registry === undefined
  const pendingDisposeCloses: Promise<void>[] = []
  let disposed = false

  const registry =
    options.registry ??
    createShoulderSessionRegistry({
      ...options.registryOptions,
      now,
      onOrphanSwept: (entry) => {
        if (!disposed) {
          for (const targetId of entry.ownedTargetIds) {
            void closeTargetSafely(adapter, entry.sessionId, targetId)
          }
        }
        options.registryOptions?.onOrphanSwept?.(entry)
      },
      onSessionDisposed: (entry) => {
        for (const targetId of entry.ownedTargetIds) {
          pendingDisposeCloses.push(closeTargetSafely(adapter, entry.sessionId, targetId))
        }
        options.registryOptions?.onSessionDisposed?.(entry)
      }
    })

  let baseUrl = formatBaseUrl(host, port)
  const routeCtx = {
    adapter,
    registry,
    maxBodyBytes,
    now,
    getBaseUrl: () => baseUrl,
    getHostAllowlist: () => hostAllowlist,
    closingTargets: new Set<string>()
  }
  const server = http.createServer((req, res) => {
    void dispatchShoulderRequest(routeCtx, req, res).catch(() => {
      sendJson(res, 500, { error: 'Internal server error' })
    })
  })

  try {
    await listenServer(server, port, host)
  } catch (error) {
    if (ownsRegistry) {
      registry.dispose()
    }
    throw error
  }

  const address = server.address() as AddressInfo | null
  if (!address || typeof address === 'string') {
    server.close()
    if (ownsRegistry) {
      registry.dispose()
    }
    throw new Error('Failed to determine bound shoulder share server address')
  }

  baseUrl = formatBaseUrl(address.address, address.port)
  hostAllowlist = createHostAllowlist(host, address.address, address.port, options.allowedHosts)

  let disposePromise: Promise<void> | undefined
  const dispose = (): Promise<void> => {
    if (disposePromise) {
      return disposePromise
    }
    disposed = true
    disposePromise = new Promise<void>((resolve) => {
      server.close(() => {
        if (ownsRegistry) {
          registry.dispose()
        }
        void Promise.all(pendingDisposeCloses).then(() => resolve())
      })
      server.closeIdleConnections?.()
      server.closeAllConnections?.()
    })
    return disposePromise
  }

  return {
    host: address.address,
    port: address.port,
    baseUrl,
    registry,
    urlForToken: (token: string) => `${baseUrl}/${encodeURIComponent(token)}/`,
    dispose
  }
}
