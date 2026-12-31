// Pure read/lookup queries over stored team invites and members.
import {
  inviteMemberAccountId,
  type TeamInviteMemberSummary,
  type TeamInviteSummary
} from '../../../../../shared/bots/team-invites'
import type { RelayDeviceBinding } from '../../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import {
  createConstantTimeHashMatcher,
  toTeamInviteMemberSummary,
  toTeamInviteSummary,
  type StoredTeamInvite,
  type StoredTeamInviteMember
} from './team-invite-store-schema'

export type TeamInviteQueryState = {
  invites: readonly StoredTeamInvite[]
  members: readonly StoredTeamInviteMember[]
  botExists: (botId: string) => boolean
}

export function isInviteMemberActive(
  state: TeamInviteQueryState,
  member: StoredTeamInviteMember
): boolean {
  if (member.revokedAt !== null) {
    return false
  }
  const invite = state.invites.find((entry) => entry.inviteId === member.inviteId)
  return invite !== undefined && invite.revokedAt === null && state.botExists(member.botId)
}

export function matchesInviteRelayDevice(
  invites: readonly StoredTeamInvite[],
  member: StoredTeamInviteMember,
  relayDeviceId?: string
): boolean {
  if (relayDeviceId === undefined) {
    return true
  }
  const invite = invites.find((entry) => entry.inviteId === member.inviteId)
  return relayDeviceId === member.deviceId || relayDeviceId === invite?.relayDeviceId
}

export function findActiveMemberBySessionToken(
  state: TeamInviteQueryState,
  token: string,
  relayDeviceId?: string
): StoredTeamInviteMember | null {
  const matches = createConstantTimeHashMatcher(token)
  for (const member of state.members) {
    if (matches(member.sessionTokenHash)) {
      return isInviteMemberActive(state, member) &&
        matchesInviteRelayDevice(state.invites, member, relayDeviceId)
        ? member
        : null
    }
  }
  return null
}

export function resolveAuthenticatedInviteMember(
  state: TeamInviteQueryState,
  deviceId: string,
  grant: { botId: string; accountId: string; inviteId?: string }
): StoredTeamInviteMember | null {
  const member = state.members.find((entry) => entry.deviceId === deviceId)
  return member &&
    member.botId === grant.botId &&
    (grant.inviteId === undefined || member.inviteId === grant.inviteId) &&
    inviteMemberAccountId(member.memberId) === grant.accountId &&
    isInviteMemberActive(state, member)
    ? member
    : null
}

export function listBotTeamInvites(
  state: TeamInviteQueryState,
  botId: string,
  now: number
): { invites: TeamInviteSummary[]; members: TeamInviteMemberSummary[] } {
  return {
    invites: state.invites
      .filter((invite) => invite.botId === botId)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((invite) => toTeamInviteSummary(invite, now)),
    members: state.members
      .filter((member) => member.botId === botId)
      .sort((a, b) => b.joinedAt - a.joinedAt)
      .map(toTeamInviteMemberSummary)
  }
}

function standingRelayBinding(binding: RelayDeviceBinding): RelayDeviceBinding {
  const { inviteExpiresAt: _ignored, ...standing } = binding
  return standing
}

export function collectActiveTeamInviteRelayBindings(
  state: TeamInviteQueryState,
  now: number
): readonly { relayBinding?: RelayDeviceBinding }[] {
  const active: { relayBinding?: RelayDeviceBinding }[] = []
  const seenDevices = new Set<string>()
  for (const member of state.members) {
    if (!isInviteMemberActive(state, member)) {
      continue
    }
    const parentInvite = state.invites.find((entry) => entry.inviteId === member.inviteId)
    const rawBinding = member.relayBinding ?? parentInvite?.relayBinding
    if (rawBinding && !seenDevices.has(rawBinding.relayDeviceId)) {
      seenDevices.add(rawBinding.relayDeviceId)
      // Active redeemed members hold standing Relay demand (no inviteExpiresAt) until revoked.
      active.push({ relayBinding: standingRelayBinding(rawBinding) })
    }
  }
  for (const invite of state.invites) {
    if (
      invite.relayBinding &&
      !seenDevices.has(invite.relayBinding.relayDeviceId) &&
      invite.revokedAt === null &&
      invite.expiresAt > now &&
      (invite.maxUses === null || invite.useCount < invite.maxUses) &&
      state.botExists(invite.botId)
    ) {
      seenDevices.add(invite.relayBinding.relayDeviceId)
      active.push({ relayBinding: invite.relayBinding })
    }
  }
  return active
}
