// Account-free role-based team invite types and constants shared across main, preload, and renderer.

export const TEAM_INVITE_ROLES = ['viewer', 'chats', 'collaborator'] as const
export type TeamInviteRole = (typeof TEAM_INVITE_ROLES)[number]

export const TEAM_INVITE_EXPIRY_PRESETS = ['1h', '24h', '7d'] as const
export type TeamInviteExpiryPreset = (typeof TEAM_INVITE_EXPIRY_PRESETS)[number]

export const TEAM_INVITE_EXPIRY_MS: Record<TeamInviteExpiryPreset, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000
}

export const TEAM_INVITE_MAX_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000
export const TEAM_INVITE_MAX_LABEL_LENGTH = 80
export const TEAM_INVITE_MAX_DISPLAY_NAME_LENGTH = 64

const INVITE_MEMBER_ACCOUNT_PREFIX = 'invite-member:'

export function isTeamInviteRole(value: unknown): value is TeamInviteRole {
  return value === 'viewer' || value === 'chats' || value === 'collaborator'
}

export function inviteMemberAccountId(memberId: string): string {
  return `${INVITE_MEMBER_ACCOUNT_PREFIX}${memberId}`
}

export function isInviteMemberAccountId(accountId: string): boolean {
  return accountId.startsWith(INVITE_MEMBER_ACCOUNT_PREFIX)
}

export type TeamInviteStatus = 'active' | 'expired' | 'revoked' | 'exhausted'

export type TeamInviteSummary = {
  inviteId: string
  botId: string
  role: TeamInviteRole
  label?: string
  createdAt: number
  expiresAt: number
  maxUses: number | null
  useCount: number
  revokedAt: number | null
  status: TeamInviteStatus
  relayAttached?: boolean
}

export type TeamInviteMemberSummary = {
  memberId: string
  inviteId: string
  botId: string
  displayName: string
  role: TeamInviteRole
  joinedAt: number
  revokedAt: number | null
  deviceId: string
}

/** Server-proven invite session metadata stamped onto status.get for invite-joined clients. */
export type TeamInviteSessionInfo = {
  botId: string
  botName?: string
  role: TeamInviteRole
  memberId: string
  inviteId: string
  displayName: string
}

/** Unverified hint embedded in pairing offers for the connect screen before status.get confirms. */
export type TeamInviteOfferHint = {
  botId: string
  role: TeamInviteRole
  botName?: string
}

export type TeamInviteCreateResult = {
  invite: TeamInviteSummary
  inviteToken: string
  pairingUrl: string
  webClientUrl: string | null
  endpoint: string | null
  relayAttached: boolean
}

export type TeamInviteListResult = {
  invites: TeamInviteSummary[]
  members: TeamInviteMemberSummary[]
}

export type TeamInviteRedeemFailureReason =
  | 'invalid_token'
  | 'invite_revoked'
  | 'invite_expired'
  | 'invite_exhausted'
  | 'bot_not_found'
  | 'store_unavailable'
