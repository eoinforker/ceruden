import { AppState, Platform } from 'react-native'
import { setKeptBotsRevoked } from '../../bots/kept-server-bot-listings'
import { processDeviceStore } from '../../device-store/device-store'
import { connect } from '../rpc/direct-rpc-connect'
import type { RpcClient } from '../rpc/rpc-client-contract'
import { createStableLogicalRpcClient } from './stable-logical-rpc-client'
import type { ConnectionLogSink } from '../../diagnostics/connection/connection-log-types'
import {
  hostDirectEndpoints,
  hostHasTailscaleRoute,
  type HostProfile
} from '../../host-catalog/host-profile'
import { directPathForEndpoint } from '../relay/mobile-direct-endpoint-probe'
import { startMobileEndpointLifecycle } from './mobile-endpoint-lifecycle'
import { watchHostRevocation } from './host-revocation-watch'
import { pinHostToRoute, usableHostRoute, type HostRoute } from './host-route'
import {
  setHostPairingRefused,
  setHostReachesOffLan
} from '../../host-descriptors/direct-pairing-installations'
import { createUndialableDirectClient, skipsDirectEndpoint } from './undialable-direct-endpoint'
import { readvertiseOnPageChange } from './mobile-runtime-capability-negotiation'
import { watchHostDeviceKeyMigration } from '../../pairing/mobile-host-device-key-migration'
import { prepareMobileDeviceKeyAuthSession } from '../encryption/mobile-device-key-auth-session'

export function openHostLogicalClient(
  savedHost: HostProfile,
  onLog: ConnectionLogSink,
  options?: { previouslyConnected?: boolean; route?: HostRoute }
): RpcClient {
  const route = usableHostRoute(savedHost, options?.route ?? 'automatic')
  const host = pinHostToRoute(savedHost, route)
  const orderedDirectEndpoints = hostDirectEndpoints(host)
  const initialDirectEndpoint = orderedDirectEndpoints[0] ?? host.endpoint
  const initialHost =
    initialDirectEndpoint === host.endpoint ? host : { ...host, endpoint: initialDirectEndpoint }
  // Keep app-visible RPC/subscription identity stable while replacing physical sockets.
  // Web runs no relay supervisor, so it must keep dialing whatever endpoint it has.
  const logical = createStableLogicalRpcClient(
    Platform.OS !== 'web' && (route === 'relay' || skipsDirectEndpoint(initialHost))
      ? createUndialableDirectClient()
      : connect(initialDirectEndpoint, host.deviceToken, host.publicKeyB64, {
          onLog,
          hostId: host.id,
          previouslyConnected: options?.previouslyConnected,
          prepareDeviceKeyAuth:
            Platform.OS === 'web'
              ? undefined
              : (allowDeviceKey) =>
                  prepareMobileDeviceKeyAuthSession({
                    hostId: host.id,
                    allowDeviceKey,
                    deviceToken: host.deviceToken
                  })
        }),
    directPathForEndpoint(initialDirectEndpoint)
  )
  if (Platform.OS === 'web') {
    return logical
  }

  setHostReachesOffLan(host.id, host.relay !== undefined || hostHasTailscaleRoute(host))
  const endpointLifecycle = startMobileEndpointLifecycle(logical, initialHost, onLog, route)
  let wasBackgrounded = AppState.currentState === 'background'
  endpointLifecycle.setForeground(AppState.currentState === 'active', false)
  const appStateSubscription = AppState.addEventListener('change', (state) => {
    if (state === 'background') {
      wasBackgrounded = true
    }
    const active = state === 'active'
    const fromBackground = active && wasBackgrounded
    if (active) {
      wasBackgrounded = false
    }
    endpointLifecycle.setForeground(active, fromBackground)
  })
  // A definite revocation (K6): cached screens go at once and stay gone until the desktop accepts this
  // phone again; drafts stay until the host is removed.
  const stopPageCapabilities = readvertiseOnPageChange(host.id, logical)
  const stopDeviceKeyMigration = watchHostDeviceKeyMigration(host.id, logical)
  const stopRevocationWipe = watchHostRevocation(logical, (revoked) => {
    const store = processDeviceStore()
    store.fenceHostCache(host.id, revoked)
    setKeptBotsRevoked(host.id, revoked)
    setHostPairingRefused(host.id, revoked)
    if (revoked) {
      void store.wipeHost(host.id, ['cache']).catch(() => undefined)
    }
  })
  const closeLogical = logical.close
  logical.close = () => {
    stopRevocationWipe()
    stopDeviceKeyMigration()
    stopPageCapabilities()
    appStateSubscription.remove()
    endpointLifecycle.stop()
    closeLogical()
  }
  logical.setHeld = (held) => endpointLifecycle.setHeld?.(held)
  logical.notifyDemand = () => endpointLifecycle.demand?.()
  const notifyLogicalForeground = logical.notifyForeground
  logical.notifyForeground = (reason = 'focus') => {
    // Foreground nudges probe/replace; re-entering setForeground would suspend healthy relays.
    endpointLifecycle.nudge(reason)
    notifyLogicalForeground(reason)
  }
  return logical
}
