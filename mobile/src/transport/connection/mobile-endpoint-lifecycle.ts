import { randomSecureBytes } from '../../platform/random-secure-bytes'
import type { ConnectionLogSink } from '../../diagnostics/connection/connection-log-types'
import type { ForegroundNudgeReason } from './connection-state'
import { hostDirectEndpoints, type HostProfile } from '../../host-catalog/host-profile'
import type { MobileRelayEndpoint } from '../../../../src/shared/remote-runtime/relay/mobile-relay-credential-contract'
import { connect } from '../rpc/direct-rpc-connect'
import { MobileEndpointSupervisor } from './mobile-endpoint-supervisor'
import { connectMobileRelayRpcSession } from '../relay/mobile-relay-rpc-session'
import { resolveRelayEndpoint } from '../../../../src/shared/remote-runtime/relay/client/relay-director-resolve'
import {
  readMobileRelayCredentialBundle,
  writeMobileRelayCredentialBundle
} from '../../host-credentials/mobile-relay-credential-bundle'
import { setRelayRouting } from '../../host-catalog/host-store'
import { setHostReachesOffLan } from '../../host-descriptors/direct-pairing-installations'
import {
  lastGoodPathWasDirectHere,
  readLocalNetworkFingerprint,
  recordHostGoodPath
} from './host-path-memory'
import { upgradeDirectMobileRelay } from '../relay/mobile-relay-direct-upgrade'
import { directPathForEndpoint } from '../relay/mobile-direct-endpoint-probe'
import { directProbeTimeoutMsForEndpoint } from '../relay/mobile-direct-return-probe'
import { MobileRelayDirectUpgradeController } from '../relay/mobile-relay-direct-upgrade-controller'
import { defaultCancelTimer, defaultScheduleTimer } from '../../platform/timer-scheduler'
import type { StableLogicalRpcClient } from './stable-logical-rpc-client'
import type { HostRoute } from './host-route'
import { skipsDirectEndpoint } from './undialable-direct-endpoint'
import {
  createHostDirectEndpointFollower,
  type HostDirectEndpointFollower
} from './host-direct-endpoint-follower'
import { createDirectEndpointRotator } from './host-direct-endpoint-rotator'
import { prepareMobileDeviceKeyAuthSession } from '../encryption/mobile-device-key-auth-session'

type EndpointLifecycle = {
  setForeground(foreground: boolean, fromBackground?: boolean): void
  setHeld?(held: boolean): void
  demand?(): void
  nudge(reason: ForegroundNudgeReason): void
  stop(): void
}

type EndpointOwner = EndpointLifecycle & {
  start(): Promise<void>
}

// A direct session redials itself; its owner only adds Relay, which this pick rules out.
const DIRECT_ONLY: EndpointOwner = {
  start: () => Promise.resolve(),
  setForeground: () => {},
  nudge: () => {},
  stop: () => {}
}

export function startMobileEndpointLifecycle(
  logical: StableLogicalRpcClient,
  initialHost: HostProfile,
  onLog: ConnectionLogSink,
  route: HostRoute
): EndpointLifecycle {
  let stopped = false
  let foreground = true
  let held = true
  let adoptedDirectEndpoint: string | null = null
  let adoptedBaselineEndpoint: string | null = null
  let owner: EndpointOwner
  // The desktop may move its direct address mid-session; the saved endpoint follows once the new one answers.
  const directEndpoints = createHostDirectEndpointFollower({
    client: logical,
    hostId: initialHost.id,
    saved: initialHost,
    openDirect: (endpoint) => openHostDirect(initialHost, endpoint, onLog),
    isForeground: () => foreground,
    onRelay: () => logical.getActivePath() === 'relay',
    now: Date.now
  })
  const directRotator = createDirectEndpointRotator({
    logical,
    endpoints: route === 'relay' ? [] : hostDirectEndpoints(initialHost),
    initialEndpoint: initialHost.endpoint,
    openDirect: (endpoint) => openHostDirect(initialHost, endpoint, onLog),
    isForeground: () => foreground,
    onAdopted: (endpoint) => {
      adoptedDirectEndpoint = endpoint
      adoptedBaselineEndpoint = directEndpoints.directEndpoint()
    }
  })
  const preferredDirectEndpoint = () => {
    const followed = directEndpoints.directEndpoint()
    return adoptedDirectEndpoint !== null && followed === adoptedBaselineEndpoint
      ? adoptedDirectEndpoint
      : followed
  }
  const clearAdoptedDirectEndpoint = () => {
    adoptedDirectEndpoint = null
    adoptedBaselineEndpoint = null
  }
  const unsubscribeDirectEndpoints = logical.onStateChange((state) => {
    if (state === 'connected') {
      directEndpoints.onConnected()
    }
  })

  const startSupervisor = async (relay: MobileRelayEndpoint): Promise<void> => {
    if (stopped) {
      return
    }
    const supervisor = createSupervisor(
      logical,
      initialHost,
      directEndpoints,
      preferredDirectEndpoint,
      clearAdoptedDirectEndpoint,
      relay,
      onLog,
      route
    )
    owner.stop()
    owner = supervisor
    // Upgraded to Relay in place: this host now reaches off its network.
    setHostReachesOffLan(initialHost.id, true)
    supervisor.setForeground(foreground)
    supervisor.setHeld(held)
    await supervisor.start()
  }

  if (initialHost.relay) {
    owner = createSupervisor(
      logical,
      initialHost,
      directEndpoints,
      preferredDirectEndpoint,
      clearAdoptedDirectEndpoint,
      initialHost.relay,
      onLog,
      route
    )
    void owner.start()
  } else if (route !== 'automatic') {
    owner = DIRECT_ONLY
  } else {
    owner = new MobileRelayDirectUpgradeController(logical, initialHost, {
      upgrade: (client, host) =>
        upgradeDirectMobileRelay({
          client,
          host,
          dependencies: { randomBytes: randomSecureBytes }
        }),
      onUpgraded: ({ relay }) => startSupervisor(relay)
    })
    void owner.start()
  }

  return {
    setForeground(next, fromBackground) {
      foreground = next
      if (!next) {
        directEndpoints.cancel()
      } else {
        directRotator.tryNext('focus')
      }
      owner.setForeground(next, fromBackground)
    },
    demand() {
      owner.demand?.()
    },
    setHeld(next) {
      held = next
      owner.setHeld?.(next)
    },
    nudge(reason) {
      // Why: a focus nudge can precede the AppState listener; keep the closure in
      // sync or a later supervisor swap would start with a stale background flag.
      if (reason !== 'network-change') {
        foreground = true
        directEndpoints.refresh()
        directRotator.tryNext('focus')
      } else {
        directRotator.tryNext('network-change')
      }
      owner.nudge(reason)
    },
    stop() {
      stopped = true
      unsubscribeDirectEndpoints()
      directRotator.stop()
      directEndpoints.stop()
      owner.stop()
    }
  }
}

function openHostDirect(host: HostProfile, endpoint: string, onLog: ConnectionLogSink) {
  return connect(endpoint, host.deviceToken, host.publicKeyB64, {
    onLog,
    hostId: host.id,
    prepareDeviceKeyAuth: (allowDeviceKey) =>
      prepareMobileDeviceKeyAuthSession({
        hostId: host.id,
        allowDeviceKey,
        deviceToken: host.deviceToken
      })
  })
}

function createSupervisor(
  logical: StableLogicalRpcClient,
  host: HostProfile,
  directEndpoints: HostDirectEndpointFollower,
  preferredDirectEndpoint: () => string,
  clearAdoptedDirectEndpoint: () => void,
  relay: MobileRelayEndpoint,
  onLog: ConnectionLogSink,
  route: HostRoute
): MobileEndpointSupervisor {
  return new MobileEndpointSupervisor(logical, host.id, relay, {
    openDirect: () => openHostDirect(host, preferredDirectEndpoint(), onLog),
    // Getters: each return probe reads the active/saved endpoint, following both rotation and host moves.
    get directPath() {
      return directPathForEndpoint(preferredDirectEndpoint())
    },
    get directProbeTimeoutMs() {
      return directProbeTimeoutMsForEndpoint(preferredDirectEndpoint())
    },
    get directUnavailable() {
      return (
        route === 'relay' || skipsDirectEndpoint({ ...host, endpoint: preferredDirectEndpoint() })
      )
    },
    openRelay: (relay, credential, confirmReqId, onHostCloseReason) =>
      connectMobileRelayRpcSession({
        relay,
        resumeToken: credential.token,
        resumeCredentialVersion: credential.version,
        resumeConfirmReqId: confirmReqId,
        deviceToken: host.deviceToken,
        desktopPublicKeyB64: host.publicKeyB64,
        onHostCloseReason,
        onLog,
        hostId: host.id,
        prepareDeviceKeyAuth: (allowDeviceKey) =>
          prepareMobileDeviceKeyAuthSession({
            hostId: host.id,
            allowDeviceKey,
            deviceToken: host.deviceToken
          })
      }),
    resolveRelay: resolveRelayEndpoint,
    readBundle: readMobileRelayCredentialBundle,
    writeBundle: writeMobileRelayCredentialBundle,
    setRelayRouting,
    lastGoodPathWasDirectHere,
    recordGoodPath: recordHostGoodPath,
    readLocalNetwork: readLocalNetworkFingerprint,
    // Only a real move: iOS and Android repeat network-change nudges on an unchanged network.
    onNetworkMoved: () => {
      clearAdoptedDirectEndpoint()
      directEndpoints.onNetworkMoved()
    },
    onLog,
    now: Date.now,
    randomBytes: randomSecureBytes,
    setTimer: defaultScheduleTimer,
    clearTimer: defaultCancelTimer
  })
}
