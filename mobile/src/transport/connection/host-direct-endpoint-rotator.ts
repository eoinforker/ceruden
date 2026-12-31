import type { RpcClient } from '../rpc/rpc-client-contract'
import type { StableLogicalRpcClient } from './stable-logical-rpc-client'
import { directPathForEndpoint } from '../relay/mobile-direct-endpoint-probe'
import { directProbeTimeoutMsForEndpoint } from '../relay/mobile-direct-return-probe'
import { isTailscaleEndpoint } from '../../../../src/shared/remote-runtime/remote-runtime-tailscale-hint'

export type DirectEndpointRotator = {
  /** Try alternate saved direct endpoints in LAN -> Tailscale priority order. */
  tryNext(reason: 'disconnect' | 'network-change' | 'focus'): void
  stop(): void
}

export type DirectEndpointRotatorClient = Pick<
  StableLogicalRpcClient,
  'getState' | 'getActivePath' | 'onStateChange' | 'migrateTo'
>

/**
 * Automatically falls back across saved direct endpoints (Home network LAN -> Tailscale IP / MagicDNS)
 * without re-pairing or manual address editing. On `network-change`, also attempts to upgrade from
 * Tailscale back to a higher-priority LAN endpoint when the phone rejoins home Wi-Fi.
 */
export function createDirectEndpointRotator(args: {
  logical: DirectEndpointRotatorClient
  endpoints: readonly string[]
  initialEndpoint: string
  openDirect: (endpoint: string) => RpcClient
  isForeground: () => boolean
  onAdopted?: (endpoint: string) => void
}): DirectEndpointRotator {
  const { logical, endpoints } = args
  if (endpoints.length <= 1) {
    return {
      tryNext: () => undefined,
      stop: () => undefined
    }
  }

  let activeEndpoint = args.initialEndpoint
  let stopped = false
  let running = false
  let rerunReason: 'disconnect' | 'network-change' | 'focus' | null = null

  const candidateOrder = (reason: 'disconnect' | 'network-change' | 'focus'): string[] => {
    // On network change while connected over Tailscale, only probe higher-priority LAN routes.
    if (reason === 'network-change' && logical.getState() === 'connected') {
      return isTailscaleEndpoint(activeEndpoint)
        ? endpoints.filter((candidate) => !isTailscaleEndpoint(candidate))
        : []
    }
    // Otherwise try every alternate route in priority order (LAN first, then Tailscale).
    return endpoints.filter((candidate) => candidate !== activeEndpoint)
  }

  const run = async (reason: 'disconnect' | 'network-change' | 'focus'): Promise<void> => {
    if (stopped || !args.isForeground()) {
      return
    }
    if (logical.getActivePath() === 'relay') {
      return
    }
    if (running) {
      rerunReason = reason
      return
    }
    const candidates = candidateOrder(reason)
    if (candidates.length === 0) {
      return
    }
    running = true
    try {
      for (const candidate of candidates) {
        if (stopped || !args.isForeground() || logical.getActivePath() === 'relay') {
          return
        }
        // Stop probing once connected unless upgrading from Tailscale back to LAN.
        if (
          logical.getState() === 'connected' &&
          !(isTailscaleEndpoint(activeEndpoint) && !isTailscaleEndpoint(candidate))
        ) {
          return
        }
        const session = args.openDirect(candidate)
        try {
          await logical.migrateTo(
            session,
            directPathForEndpoint(candidate),
            directProbeTimeoutMsForEndpoint(candidate)
          )
          activeEndpoint = candidate
          args.onAdopted?.(candidate)
          return
        } catch {
          session.close()
        }
      }
    } finally {
      running = false
      const pending = rerunReason
      rerunReason = null
      if (pending && !stopped) {
        void run(pending)
      }
    }
  }

  const unsubscribe = logical.onStateChange((state) => {
    if (state === 'reconnecting' || state === 'disconnected') {
      void run('disconnect')
    }
  })

  return {
    tryNext(reason) {
      void run(reason)
    },
    stop() {
      stopped = true
      rerunReason = null
      unsubscribe()
    }
  }
}
