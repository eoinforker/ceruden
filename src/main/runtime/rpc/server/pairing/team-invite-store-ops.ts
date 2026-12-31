// Pure state transitions for team invite redemption and revocation (zero I/O, deterministic clock).
import { randomUUID } from 'node:crypto'
import {
  TEAM_INVITE_MAX_EXPIRY_MS,
  type TeamInviteMemberSummary,
  type TeamInviteRedeemFailureReason,
  type TeamInviteRole,
  type TeamInviteSummary
} from '../../../../../shared/bots/team-invites'
import { isDevicePublicKeyB64 } from '../../../../../shared/remote-runtime/pairing/device-key-proof'
import type { RelayDeviceBinding } from '../../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import {
  createConstantTimeHashMatcher,
  defaultInviteMemberName,
  hashTeamInviteToken,
  mintTeamInviteSecret,
  mintTeamMemberSessionSecret,
  sanitizeInviteDisplayName,
  toTeamInviteMemberSummary,
  toTeamInviteSummary,
  type StoredTeamInvite,
  type StoredTeamInviteMember
} from './team-invite-store-schema'

export function buildNewTeamInviteRecord(args: {
  botId: string
  role: TeamInviteRole
  expiresInMs: number
  maxUses: number | null
  label?: string
  relayDeviceId?: string
  relayBinding?: RelayDeviceBinding
  now: number
}): { record: StoredTeamInvite; inviteToken: string; summary: TeamInviteSummary } {
  const clampedExpiry = Math.min(Math.max(1_000, args.expiresInMs), TEAM_INVITE_MAX_EXPIRY_MS)
  const inviteToken = mintTeamInviteSecret()
  const label = args.label?.trim()
  const record: StoredTeamInvite = {
    inviteId: randomUUID(),
    botId: args.botId,
    role: args.role,
    tokenHash: hashTeamInviteToken(inviteToken),
    ...(label ? { label } : {}),
    createdAt: args.now,
    expiresAt: args.now + clampedExpiry,
    maxUses: args.maxUses,
    useCount: 0,
    revokedAt: null,
    ...(args.relayDeviceId ? { relayDeviceId: args.relayDeviceId } : {}),
    ...(args.relayBinding ? { relayBinding: args.relayBinding } : {})
  }
  return { record, inviteToken, summary: toTeamInviteSummary(record, args.now) }
}

export type TeamInviteRevokeResult = {
  invite: TeamInviteSummary | null
  revokedDeviceIds: string[]
  revokedRelayBindings: RelayDeviceBinding[]
}

export type TeamInviteMemberRevokeResult = {
  member: TeamInviteMemberSummary | null
  revokedDeviceId: string | null
  revokedRelayBinding: RelayDeviceBinding | null
}

export function planTeamInviteRedemption(args: {
  invites: readonly StoredTeamInvite[]
  members: readonly StoredTeamInviteMember[]
  token: string
  now: number
  botExists: (botId: string) => boolean
  displayName?: string
  devicePublicKeyB64?: string
  relayDeviceId?: string
}):
  | {
      ok: true
      invites: StoredTeamInvite[]
      members: StoredTeamInviteMember[]
      member: StoredTeamInviteMember
      sessionToken: string
    }
  | { ok: false; reason: TeamInviteRedeemFailureReason } {
  if (args.devicePublicKeyB64 !== undefined && !isDevicePublicKeyB64(args.devicePublicKeyB64)) {
    return { ok: false, reason: 'invalid_token' }
  }
  const matches = createConstantTimeHashMatcher(args.token)
  const invite = args.invites.find((entry) => matches(entry.tokenHash))
  if (!invite) {
    return { ok: false, reason: 'invalid_token' }
  }
  if (args.relayDeviceId !== undefined && args.relayDeviceId !== invite.relayDeviceId) {
    return { ok: false, reason: 'invalid_token' }
  }
  if (invite.revokedAt !== null) {
    return { ok: false, reason: 'invite_revoked' }
  }
  if (invite.expiresAt <= args.now) {
    return { ok: false, reason: 'invite_expired' }
  }
  if (invite.maxUses !== null && invite.useCount >= invite.maxUses) {
    return { ok: false, reason: 'invite_exhausted' }
  }
  if (!args.botExists(invite.botId)) {
    return { ok: false, reason: 'bot_not_found' }
  }
  const nextUseCount = invite.useCount + 1
  const updatedInvite: StoredTeamInvite = { ...invite, useCount: nextUseCount }
  const sessionToken = mintTeamMemberSessionSecret()
  const member: StoredTeamInviteMember = {
    memberId: randomUUID(),
    inviteId: invite.inviteId,
    botId: invite.botId,
    displayName:
      sanitizeInviteDisplayName(args.displayName) ??
      defaultInviteMemberName(invite.role, nextUseCount),
    role: invite.role,
    deviceId: randomUUID(),
    sessionTokenHash: hashTeamInviteToken(sessionToken),
    ...(args.devicePublicKeyB64 ? { devicePublicKeyB64: args.devicePublicKeyB64 } : {}),
    joinedAt: args.now,
    revokedAt: null
  }
  return {
    ok: true,
    invites: args.invites.map((entry) => (entry === invite ? updatedInvite : entry)),
    members: [...args.members, member],
    member,
    sessionToken
  }
}

export function planRevokeTeamInvite(args: {
  invites: readonly StoredTeamInvite[]
  members: readonly StoredTeamInviteMember[]
  botId: string
  inviteId: string
  now: number
}): {
  invites: StoredTeamInvite[]
  members: StoredTeamInviteMember[]
  result: TeamInviteRevokeResult
} {
  const target = args.invites.find(
    (entry) => entry.botId === args.botId && entry.inviteId === args.inviteId
  )
  if (!target) {
    return {
      invites: [...args.invites],
      members: [...args.members],
      result: { invite: null, revokedDeviceIds: [], revokedRelayBindings: [] }
    }
  }
  const updatedInvite: StoredTeamInvite =
    target.revokedAt === null ? { ...target, revokedAt: args.now } : target
  const revokedDeviceIds: string[] = []
  const revokedRelayBindings: RelayDeviceBinding[] = []
  if (target.relayDeviceId) {
    revokedDeviceIds.push(target.relayDeviceId)
  }
  if (target.relayBinding) {
    revokedRelayBindings.push(target.relayBinding)
  }
  const invites = args.invites.map((entry) => (entry === target ? updatedInvite : entry))
  const members = args.members.map((member) => {
    if (member.inviteId !== args.inviteId || member.botId !== args.botId) {
      return member
    }
    revokedDeviceIds.push(member.deviceId)
    if (member.relayBinding) {
      revokedRelayBindings.push(member.relayBinding)
    }
    return member.revokedAt === null ? { ...member, revokedAt: args.now } : member
  })
  return {
    invites,
    members,
    result: {
      invite: toTeamInviteSummary(updatedInvite, args.now),
      revokedDeviceIds,
      revokedRelayBindings
    }
  }
}

export function planRevokeTeamInviteMember(args: {
  members: readonly StoredTeamInviteMember[]
  botId: string
  memberId: string
  now: number
}): { members: StoredTeamInviteMember[]; result: TeamInviteMemberRevokeResult } {
  const target = args.members.find(
    (entry) => entry.botId === args.botId && entry.memberId === args.memberId
  )
  if (!target) {
    return {
      members: [...args.members],
      result: { member: null, revokedDeviceId: null, revokedRelayBinding: null }
    }
  }
  const updated: StoredTeamInviteMember =
    target.revokedAt === null ? { ...target, revokedAt: args.now } : target
  return {
    members: args.members.map((entry) => (entry === target ? updated : entry)),
    result: {
      member: toTeamInviteMemberSummary(updated),
      revokedDeviceId: updated.deviceId,
      revokedRelayBinding: updated.relayBinding ?? null
    }
  }
}

export function planRevokeBotInvites(args: {
  invites: readonly StoredTeamInvite[]
  members: readonly StoredTeamInviteMember[]
  botId: string
  now: number
}): {
  changed: boolean
  invites: StoredTeamInvite[]
  members: StoredTeamInviteMember[]
  revokedDeviceIds: string[]
  revokedRelayBindings: RelayDeviceBinding[]
} {
  let changed = false
  const revokedDeviceIds: string[] = []
  const revokedRelayBindings: RelayDeviceBinding[] = []
  const invites = args.invites.map((invite) => {
    if (invite.botId !== args.botId || invite.revokedAt !== null) {
      return invite
    }
    changed = true
    if (invite.relayDeviceId) {
      revokedDeviceIds.push(invite.relayDeviceId)
    }
    if (invite.relayBinding) {
      revokedRelayBindings.push(invite.relayBinding)
    }
    return { ...invite, revokedAt: args.now }
  })
  const members = args.members.map((member) => {
    if (member.botId !== args.botId || member.revokedAt !== null) {
      return member
    }
    changed = true
    revokedDeviceIds.push(member.deviceId)
    if (member.relayBinding) {
      revokedRelayBindings.push(member.relayBinding)
    }
    return { ...member, revokedAt: args.now }
  })
  return { changed, invites, members, revokedDeviceIds, revokedRelayBindings }
}
