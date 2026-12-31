// Schema, constant-time SHA-256 token matching, and summary projections for account-free team invites.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import {
  TEAM_INVITE_MAX_DISPLAY_NAME_LENGTH,
  TEAM_INVITE_MAX_LABEL_LENGTH,
  TEAM_INVITE_ROLES,
  type TeamInviteMemberSummary,
  type TeamInviteRole,
  type TeamInviteStatus,
  type TeamInviteSummary
} from '../../../../../shared/bots/team-invites'
import { isDevicePublicKeyB64 } from '../../../../../shared/remote-runtime/pairing/device-key-proof'
import type { RelayDeviceBinding } from '../../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import { validRelayBinding } from './device-registry-row-validation'
import { hashPairingToken, isPairingTokenHash, MAX_PAIRING_TOKEN_LENGTH } from './device-token-hash'

export type StoredTeamInvite = {
  inviteId: string
  botId: string
  role: TeamInviteRole
  tokenHash: string
  label?: string
  createdAt: number
  expiresAt: number
  maxUses: number | null
  useCount: number
  revokedAt: number | null
  relayDeviceId?: string
  relayBinding?: RelayDeviceBinding
}

export type StoredTeamInviteMember = {
  memberId: string
  inviteId: string
  botId: string
  displayName: string
  role: TeamInviteRole
  deviceId: string
  sessionTokenHash: string
  devicePublicKeyB64?: string
  joinedAt: number
  revokedAt: number | null
  relayBinding?: RelayDeviceBinding
}

const NonEmpty = lazyZodSchema(() => z.string().min(1))
const TokenHash = lazyZodSchema(() => z.string().refine(isPairingTokenHash))
const RoleSchema = lazyZodSchema(() => z.enum(TEAM_INVITE_ROLES))

const StoredInviteRowSchema = lazyZodSchema(() =>
  z.object({
    inviteId: NonEmpty,
    botId: NonEmpty,
    role: RoleSchema,
    tokenHash: TokenHash,
    label: z.string().max(TEAM_INVITE_MAX_LABEL_LENGTH).optional(),
    createdAt: z.number().finite(),
    expiresAt: z.number().finite(),
    maxUses: z.number().int().min(1).nullable(),
    useCount: z.number().int().min(0),
    revokedAt: z.number().finite().nullable(),
    relayDeviceId: NonEmpty.optional(),
    relayBinding: z.unknown().optional()
  })
)

const StoredMemberRowSchema = lazyZodSchema(() =>
  z.object({
    memberId: NonEmpty,
    inviteId: NonEmpty,
    botId: NonEmpty,
    displayName: z.string().min(1).max(TEAM_INVITE_MAX_DISPLAY_NAME_LENGTH),
    role: RoleSchema,
    deviceId: NonEmpty,
    sessionTokenHash: TokenHash,
    devicePublicKeyB64: z.string().refine(isDevicePublicKeyB64).optional(),
    joinedAt: z.number().finite(),
    revokedAt: z.number().finite().nullable(),
    relayBinding: z.unknown().optional()
  })
)

export const TeamInvitesFileSchema = lazyZodSchema(() =>
  z.object({
    v: z.literal(1),
    invites: z.array(z.unknown()),
    members: z.array(z.unknown())
  })
)

export function parseStoredTeamInvite(value: unknown): StoredTeamInvite | null {
  const parsed = StoredInviteRowSchema.safeParse(value)
  if (!parsed.success) {
    return null
  }
  const { relayBinding, ...rest } = parsed.data
  const binding = rest.relayDeviceId
    ? validRelayBinding(relayBinding, rest.relayDeviceId)
    : undefined
  return binding ? { ...rest, relayBinding: binding } : rest
}

export function parseStoredTeamInviteMember(value: unknown): StoredTeamInviteMember | null {
  const parsed = StoredMemberRowSchema.safeParse(value)
  if (!parsed.success) {
    return null
  }
  const { relayBinding, ...rest } = parsed.data
  const binding = validRelayBinding(relayBinding, rest.deviceId)
  return binding ? { ...rest, relayBinding: binding } : rest
}

export function hashTeamInviteToken(token: string): string {
  return hashPairingToken(token)
}

export function mintTeamInviteSecret(): string {
  return `cti_${randomBytes(24).toString('hex')}`
}

export function mintTeamMemberSessionSecret(): string {
  return `ctm_${randomBytes(24).toString('hex')}`
}

export function createConstantTimeHashMatcher(candidate: string): (storedHash: string) => boolean {
  if (!candidate || candidate.length > MAX_PAIRING_TOKEN_LENGTH) {
    return () => false
  }
  const candidateBuf = Buffer.from(hashTeamInviteToken(candidate), 'utf8')
  return (storedHash: string): boolean => {
    const storedBuf = Buffer.from(storedHash, 'utf8')
    return storedBuf.length === candidateBuf.length && timingSafeEqual(storedBuf, candidateBuf)
  }
}

export function sanitizeInviteDisplayName(raw: string | undefined): string | null {
  if (!raw) {
    return null
  }
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, TEAM_INVITE_MAX_DISPLAY_NAME_LENGTH)
  return cleaned.length > 0 ? cleaned : null
}

export function defaultInviteMemberName(role: TeamInviteRole, index: number): string {
  const title = role === 'viewer' ? 'Viewer' : role === 'chats' ? 'Guest' : 'Collaborator'
  return `${title} ${index}`
}

export function inviteStatusOf(invite: StoredTeamInvite, now: number): TeamInviteStatus {
  if (invite.revokedAt !== null) {
    return 'revoked'
  }
  if (invite.expiresAt <= now) {
    return 'expired'
  }
  if (invite.maxUses !== null && invite.useCount >= invite.maxUses) {
    return 'exhausted'
  }
  return 'active'
}

export function toTeamInviteSummary(invite: StoredTeamInvite, now: number): TeamInviteSummary {
  return {
    inviteId: invite.inviteId,
    botId: invite.botId,
    role: invite.role,
    ...(invite.label ? { label: invite.label } : {}),
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    useCount: invite.useCount,
    revokedAt: invite.revokedAt,
    status: inviteStatusOf(invite, now),
    ...(invite.relayBinding ? { relayAttached: true } : {})
  }
}

export function toTeamInviteMemberSummary(member: StoredTeamInviteMember): TeamInviteMemberSummary {
  return {
    memberId: member.memberId,
    inviteId: member.inviteId,
    botId: member.botId,
    displayName: member.displayName,
    role: member.role,
    joinedAt: member.joinedAt,
    revokedAt: member.revokedAt,
    deviceId: member.deviceId
  }
}
