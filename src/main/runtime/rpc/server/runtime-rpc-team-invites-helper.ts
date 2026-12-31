// Server-side helper for account-free role-based team invite minting, restricted device-self auth, and revocation cleanup.
import { randomUUID } from 'node:crypto'
import type {
  TeamInviteCreateResult,
  TeamInviteListResult,
  TeamInviteMemberSummary,
  TeamInviteSessionInfo,
  TeamInviteSummary
} from '../../../../shared/bots/team-invites'
import { TEAM_INVITE_EXPIRY_MS } from '../../../../shared/bots/team-invites'
import type { BotTeamInvitesCreateParams } from '../../../../shared/rpc-contract/bots-team-invites-params'
import { encodePairingOffer } from '../../../../shared/remote-runtime/pairing/pairing'
import {
  PAIRING_OFFER_VERSION,
  type PairingRelay
} from '../../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import {
  sanitizeDeviceLabel,
  verifyDeviceProof
} from '../../../../shared/remote-runtime/pairing/device-key-proof'
import type { RelayDeviceBinding } from '../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import type { DeviceSelfRpcContext } from '../core'
import type { AuthenticatedMobileSocket } from '../mobile/mobile-socket-wiring'
import { teamInviteCallerScopeOf, teamInviteMemberPrincipalOf } from './pairing/device-principal'
import { createWebClientUrl, type MobileRelayPairingProvider } from './runtime-rpc-pairing-types'
import { getDefaultPairingAddress } from './pairing/network/pairing-network-interfaces'
import {
  resolveAdvertisedPairingEndpoint,
  resolveAdvertisedPairingHostname,
  resolveFallbackPairingEndpoints
} from './pairing/network/pairing-endpoint'
import type { TeamInviteStore } from './pairing/team-invite-store'
import type { StoredTeamInviteMember } from './pairing/team-invite-store-schema'
import { classifyRemotePairingHostname } from '../../../../shared/remote-runtime/pairing/remote-pairing-address'

export type BotTeamInviteHost = {
  createTeamInvite: (params: BotTeamInvitesCreateParams) => Promise<TeamInviteCreateResult>
  listTeamInvites: (botId: string) => TeamInviteListResult
  revokeTeamInvite: (
    botId: string,
    inviteId: string
  ) => Promise<{ invite: TeamInviteSummary | null }>
  revokeTeamInviteMember: (
    botId: string,
    memberId: string
  ) => Promise<{ member: TeamInviteMemberSummary | null }>
  revokeBotTeamInvites: (botId: string) => Promise<void>
}

export type TeamInviteMintDeps = {
  store: TeamInviteStore
  botNameOf: (botId: string) => string | null
  getWebSocketEndpoint: () => string | null
  getNetworkExposureBindHost: () => string
  ensureNetworkExposure: () => Promise<void>
  getE2EEPublicKey: () => string | null
  webClientRoot: string | undefined
  getRelayProvider: () => MobileRelayPairingProvider | null
  queueRelayDeviceRevoke: (binding: RelayDeviceBinding) => boolean
  notifyRelayDemandChanged: () => void
}

export async function mintTeamInviteLink(
  deps: TeamInviteMintDeps,
  params: BotTeamInvitesCreateParams
): Promise<TeamInviteCreateResult> {
  const botName = deps.botNameOf(params.botId)
  if (botName === null) {
    throw new Error('bot_not_found')
  }
  const publicKeyB64 = deps.getE2EEPublicKey()
  const wsEndpoint = deps.getWebSocketEndpoint()
  if (!publicKeyB64 || !wsEndpoint) {
    throw new Error('team_invite_pairing_unavailable')
  }
  const candidateAddress =
    params.address ?? (await getDefaultPairingAddress(deps.getNetworkExposureBindHost()))
  const hostname = candidateAddress ? resolveAdvertisedPairingHostname(candidateAddress) : null
  if (hostname && classifyRemotePairingHostname(hostname) !== 'loopback') {
    await deps.ensureNetworkExposure().catch(() => undefined)
  }
  const advertised = resolveAdvertisedPairingEndpoint(wsEndpoint, candidateAddress)
  const endpoint = advertised.ok ? advertised.endpoint : wsEndpoint
  const endpoints = resolveFallbackPairingEndpoints(wsEndpoint, endpoint)

  const relayProvider = params.relay === false ? null : deps.getRelayProvider()
  let relay: PairingRelay | undefined
  let relayBinding: RelayDeviceBinding | undefined
  let relayDeviceId: string | undefined
  if (relayProvider) {
    const candidateRelayDeviceId = randomUUID()
    try {
      const minted = await relayProvider.createPairingRelay(candidateRelayDeviceId)
      relay = minted.relay
      relayBinding = minted.binding
      relayDeviceId = candidateRelayDeviceId
    } catch {
      // Relay is best-effort when direct endpoint is available; never block local/LAN invites.
    }
  }

  const expiresInMs = params.expiresInMs ?? TEAM_INVITE_EXPIRY_MS[params.expiryPreset ?? '24h']
  const maxUses =
    params.maxUses !== undefined ? params.maxUses : params.singleUse === false ? null : 1

  let created: Awaited<ReturnType<TeamInviteStore['createInvite']>>
  try {
    created = await deps.store.createInvite({
      botId: params.botId,
      role: params.role,
      expiresInMs,
      maxUses,
      label: params.label,
      relayDeviceId,
      relayBinding
    })
  } catch (error) {
    if (relayBinding) {
      deps.queueRelayDeviceRevoke(relayBinding)
    }
    throw error
  }
  if (relayBinding) {
    deps.notifyRelayDemandChanged()
  }

  const pairingUrl = encodePairingOffer({
    v: PAIRING_OFFER_VERSION,
    endpoint,
    ...(endpoints ? { endpoints } : {}),
    deviceToken: created.inviteToken,
    publicKeyB64,
    pairedDeviceId: relayDeviceId ?? created.invite.inviteId,
    scope: 'runtime',
    ...(relay ? { relay } : {}),
    teamInvite: {
      botId: params.botId,
      role: params.role,
      ...(botName ? { botName } : {})
    }
  })
  const webClientUrl = deps.webClientRoot ? createWebClientUrl(endpoint, pairingUrl) : null
  return {
    invite: created.invite,
    inviteToken: created.inviteToken,
    pairingUrl,
    webClientUrl,
    endpoint,
    relayAttached: relay !== undefined
  }
}

/** Restricted device-self RPC context for an invite member: binds ONLY this member's key/token in TeamInviteStore. */
export function createTeamInviteDeviceSelf(
  store: TeamInviteStore,
  socket: AuthenticatedMobileSocket
): DeviceSelfRpcContext {
  return {
    registerDeviceKey: async (params) => {
      if (!socket.transcriptHashB64) {
        throw new Error('device_key_requires_e2ee_v2')
      }
      if (
        !verifyDeviceProof({
          devicePublicKeyB64: params.devicePublicKeyB64,
          deviceProofB64: params.deviceProofB64,
          purpose: 'register',
          transcriptHashB64: socket.transcriptHashB64
        })
      ) {
        throw new Error('bad_proof')
      }
      const label = sanitizeDeviceLabel(params.deviceLabel, '')
      const updated = await store.registerMemberDeviceKey(
        socket.device.deviceId,
        params.devicePublicKeyB64,
        label || undefined
      )
      if (!updated) {
        throw new Error('unauthorized')
      }
      return { deviceId: updated.deviceId, credentialRevision: 0 }
    },
    exchangePairingTicket: async (params) => {
      const ok = await store.exchangeMemberSessionToken(socket.device.deviceId, params.deviceToken)
      if (!ok) {
        throw new Error('unauthorized')
      }
      return { deviceId: socket.device.deviceId }
    },
    declareCerudenAccount: () => undefined,
    cerudenAccount: () => null,
    clientInstanceId: () => undefined
  }
}

export function buildTeamInviteSessionInfo(
  member: StoredTeamInviteMember,
  botName: string | undefined
): TeamInviteSessionInfo {
  return {
    botId: member.botId,
    ...(botName ? { botName } : {}),
    role: member.role,
    memberId: member.memberId,
    inviteId: member.inviteId,
    displayName: member.displayName
  }
}

export async function dispatchTeamInviteSocketRequest<TRequest, TStager>(args: {
  store: TeamInviteStore | null
  socket: AuthenticatedMobileSocket
  share: { botId: string; accountId: string; inviteId?: string }
  botNameOf: (botId: string) => string | undefined
  replyUnauthorized: () => void
  admit: (deviceId: string) => { request: TRequest; stager: TStager } | null
  dispatch: (
    request: TRequest,
    device: {
      deviceId: string
      parentDeviceId: undefined
      scope: 'runtime'
      principal: ReturnType<typeof teamInviteMemberPrincipalOf>
      callerScope: ReturnType<typeof teamInviteCallerScopeOf>
      stager: TStager
      teamInviteSession: TeamInviteSessionInfo
    },
    paired: { deviceSelf: DeviceSelfRpcContext }
  ) => Promise<void>
}): Promise<void> {
  const member = args.store?.resolveAuthenticatedMember(args.socket.device.deviceId, args.share)
  if (!member || !args.store) {
    args.replyUnauthorized()
    return
  }
  const admitted = args.admit(member.deviceId)
  if (!admitted) {
    return
  }
  await args.dispatch(
    admitted.request,
    {
      deviceId: member.deviceId,
      parentDeviceId: undefined,
      scope: 'runtime',
      principal: teamInviteMemberPrincipalOf(member),
      callerScope: teamInviteCallerScopeOf(member),
      stager: admitted.stager,
      teamInviteSession: buildTeamInviteSessionInfo(member, args.botNameOf(member.botId))
    },
    { deviceSelf: createTeamInviteDeviceSelf(args.store, args.socket) }
  )
}

export function cleanupRevokedTeamInviteDevices(
  deps: {
    terminateDeviceConnections: (deviceId: string) => void
    queueRelayDeviceRevoke: (binding: RelayDeviceBinding) => boolean
    forgetClientNavigationState: (deviceId: string) => void
    notifyRelayDemandChanged: () => void
  },
  deviceIds: readonly string[],
  relayBindings: readonly RelayDeviceBinding[]
): void {
  for (const binding of relayBindings) {
    deps.queueRelayDeviceRevoke(binding)
  }
  for (const deviceId of deviceIds) {
    deps.terminateDeviceConnections(deviceId)
    deps.forgetClientNavigationState(deviceId)
  }
  if (relayBindings.length > 0) {
    deps.notifyRelayDemandChanged()
  }
}
