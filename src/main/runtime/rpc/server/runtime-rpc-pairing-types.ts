import type { CerudenRuntimeService } from '../../ceruden-runtime'
import type { RpcAnyMethodDeclaration } from '../core'
import type { DeviceRegistry } from './pairing/device-registry'
import type { BotShareDeviceStore } from './pairing/bot-share-device-store'
import type { TeamInviteStore } from './pairing/team-invite-store'
import type { E2EEKeypair } from './pairing/e2ee-keypair'
import type { MobileSocketTransportMetadata } from '../mobile/mobile-socket-wiring'
import type { ServeNetworkSourceOptions } from './serve-network-source-policy'
import type { PairingRelay } from '../../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { MobilePairingConnectionMode } from '../../../../shared/remote-runtime/pairing/mobile-pairing-connection-mode'
import type { RuntimePairingReach } from '../../../../shared/remote-runtime/pairing/runtime-pairing-reach'
import type { MobileRelayMintFailure } from '../../../../shared/remote-runtime/relay/mobile-relay-mint-failure'
import type {
  DeviceCredentialInstalled,
  PairingGetEndpointsParams,
  PairingGetEndpointsResult,
  PairingProvisionRelayParams
} from '../../../../shared/remote-runtime/relay/mobile-relay-credential-contract'
import type {
  RelayDeviceBinding,
  RelayRevokeOutboxItem
} from '../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import type { PairingOfferUnavailableReason } from '../../../../shared/remote-runtime/cerudend-distribution/cerudend-health-types'
import type { DeviceScope } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { RuntimeDeviceGrant } from '../callers/rpc-method-permission'

export const DEFAULT_WS_PORT = 6768

// Unpaired desktop starts on loopback; explicit network pairing or serve may expose interfaces.
export const WS_BIND_HOST_LOOPBACK = '127.0.0.1'
export const WS_BIND_HOST_ALL_INTERFACES = '0.0.0.0'

// Bracket IPv6 or new URL cannot parse the advertised endpoint.
export function formatWsEndpoint(host: string, port: number): string {
  return `ws://${host.includes(':') ? `[${host}]` : host}:${port}`
}

export type CerudenRuntimeRpcServerOptions = {
  runtime: CerudenRuntimeService
  userDataPath: string
  pid?: number
  platform?: NodeJS.Platform
  enableWebSocket?: boolean
  wsPort?: number
  // Explicit serve pins precede persisted fallback ports (#8535).
  preferPinnedWsPort?: boolean
  // Strict port pins refuse occupied ports instead of silently moving (#26603).
  requirePinnedWsPort?: boolean
  // Only explicit serve opt-in and E2E expose at startup; desktop widens when network pairing requires it.
  exposeNetworkByDefault?: boolean
  /** Explicit address pins govern the whole process: override startup exposure and reconnect defaults, and refuse pairing-time widening. Loopback must survive pairing and restart. */
  pinnedBindHost?: string
  // `ceru serve` only: refuse public source addresses unless allowed (desktop listeners never filter).
  serveNetworkSources?: ServeNetworkSourceOptions
  onRemoteRuntimeClientReady?: {
    notify: () => void
    includeForwardedPairings: boolean
  }
  webClientRoot?: string
  // Test-only timing overrides; production keeps design §3.1 defaults.
  keepaliveIntervalMs?: number
  longPollCap?: number
  /** An update candidate binds its endpoints but answers nothing until `openCommittedAdmission`. */
  fenceUntilCommitted?: boolean
  // Why: test-only override for the ownership reclaim cadence.
  metadataOwnershipPollMs?: number
  // Why: tests may inject inert protocol stages before production authorization registers them.
  methods?: readonly RpcAnyMethodDeclaration[]
}

export type PairingOfferUnavailable = {
  available: false
  reason: PairingOfferUnavailableReason
  guidance: string
  /** Present when an Anywhere mint refused to silently fall back to LAN-only. */
  relayFailure?: MobileRelayMintFailure
}

export type MobilePairingOfferArgs = {
  address?: string | null
  fallbackAddresses?: readonly string[]
  connectionMode?: MobilePairingConnectionMode
  name?: string
  rotate?: boolean
  offerTtlMs?: number
  createdByDeviceId?: string
  reach?: RuntimePairingReach
  // 'as-bound': advertise only what the listener answers now and never widen it.
  exposure?: 'widen' | 'as-bound'
}

export type CreatePairingOfferArgs = {
  address?: string | null
  fallbackAddresses?: readonly string[]
  name?: string
  rotate?: boolean
  scope?: DeviceScope
  // Persist local-only policy on grants so reconnect cannot expose every interface; other callers default to network reach.
  reach?: RuntimePairingReach
  // Grant administrative permissions only at pairing, never as later device upgrades.
  grants?: readonly RuntimeDeviceGrant[]
  // Desktop UI only; absent keeps headless offers valid until scanned.
  offerTtlMs?: number
  // The paired client whose terminal asked; revoking it revokes the offer and whoever paired with it.
  createdByDeviceId?: string
  // Pre-allocated id for automatic Relay offers whose invite mints before persisting to ceruden-devices.json.
  deviceId?: string
}

export type CreatePairingOfferResult =
  | PairingOfferUnavailable
  | {
      available: true
      pairingUrl: string
      endpoint: string
      endpoints?: string[]
      deviceId: string
      webClientUrl: string | null
      offerExpiresAt: number | null
    }

export const RELAY_PAIRING_REQUEST_SUPERSEDED: PairingOfferUnavailable = {
  available: false,
  reason: 'relay_mint_failed',
  guidance: 'The Relay pairing request was replaced by a newer connection choice.',
  relayFailure: {
    code: 'relay_request_superseded',
    stage: 'binding_failed',
    message: 'Relay pairing request superseded'
  }
}

export type MobilePairingOfferAvailable = {
  available: true
  pairingUrl: string
  endpoint: string
  endpoints?: string[]
  deviceId: string
  webClientUrl: string | null
  /** Null when the offer stays valid until scanned. */
  offerExpiresAt: number | null
  /** Mode the offer actually encodes. */
  connectionMode: MobilePairingConnectionMode
}

export type MobilePairingOffer = PairingOfferUnavailable | MobilePairingOfferAvailable

export type MobileRelayPairingOfferInFlight = {
  generation: number
  createdByDeviceId: string | undefined
  address: string | null
  reach: RuntimePairingReach
  rotate: boolean
  request: Promise<MobilePairingOffer>
}

export type PairingIdentityInitialization =
  | {
      ok: true
      deviceRegistry: DeviceRegistry
      botShareDevices: BotShareDeviceStore
      teamInvites: TeamInviteStore
      e2eeKeypair: E2EEKeypair
    }
  | { ok: false; failure: PairingOfferUnavailable }

export function pairingUnavailable(
  reason: PairingOfferUnavailableReason,
  guidance: string
): PairingOfferUnavailable {
  return { available: false, reason, guidance }
}

export const DEVICE_REGISTRY_UNAVAILABLE_GUIDANCE =
  'The pairing registry is unavailable. Verify that the Ceruden data directory is writable.'
export const E2EE_KEY_UNAVAILABLE_GUIDANCE =
  'The E2EE identity is unavailable. Verify that the Ceruden data directory is writable.'

export type MobileRelayPairingProvider = {
  createPairingRelay(
    relayDeviceId: string
  ): Promise<{ relay: PairingRelay; binding: RelayDeviceBinding }>
  onDeviceRevokeQueued(item: RelayRevokeOutboxItem): void
  onDemandStateChanged?(): void
  getEndpoints(
    context: MobilePairingConnectionContext,
    params: PairingGetEndpointsParams
  ): Promise<PairingGetEndpointsResult>
  provisionRelay(
    context: MobilePairingConnectionContext,
    params: PairingProvisionRelayParams
  ): Promise<DeviceCredentialInstalled>
}

export type MobilePairingConnectionContext = Readonly<{
  deviceId: string
  connectionId: string
  transport: MobileSocketTransportMetadata
}>

// Keepalive counts as traffic at both ends so long polls survive 30s/60s idle limits (design §3.1).

export function createWebClientUrl(endpoint: string, pairingUrl: string): string {
  const url = new URL(endpoint)
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = webClientPathForEndpoint(url.pathname)
  url.search = ''
  // Credential-bearing pairing fragments stay out of proxy logs and Referer headers.
  url.hash = `pairing=${encodeURIComponent(pairingUrl)}`
  return url.toString()
}

export function webClientPathForEndpoint(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/web-index.html'
  }
  return `${pathname.replace(/\/$/, '')}/web-index.html`
}
