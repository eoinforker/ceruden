import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import {
  TEAM_INVITE_EXPIRY_PRESETS,
  TEAM_INVITE_MAX_EXPIRY_MS,
  TEAM_INVITE_MAX_LABEL_LENGTH,
  TEAM_INVITE_ROLES
} from '../bots/team-invites'

export const BotTeamInvitesCreate = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    role: z.enum(TEAM_INVITE_ROLES),
    expiryPreset: z.enum(TEAM_INVITE_EXPIRY_PRESETS).optional(),
    expiresInMs: z.number().int().positive().max(TEAM_INVITE_MAX_EXPIRY_MS).optional(),
    singleUse: z.boolean().optional(),
    maxUses: z.number().int().min(1).max(1000).nullable().optional(),
    label: z.string().trim().max(TEAM_INVITE_MAX_LABEL_LENGTH).optional(),
    address: z.string().trim().min(1).optional(),
    relay: z.boolean().optional()
  })
)

export const BotTeamInvitesList = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1)
  })
)

export const BotTeamInvitesRevokeInvite = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    inviteId: z.string().min(1)
  })
)

export const BotTeamInvitesRevokeMember = lazyZodSchema(() =>
  z.object({
    botId: z.string().min(1),
    memberId: z.string().min(1)
  })
)

export type BotTeamInvitesCreateParams = z.infer<typeof BotTeamInvitesCreate>
export type BotTeamInvitesListParams = z.infer<typeof BotTeamInvitesList>
export type BotTeamInvitesRevokeInviteParams = z.infer<typeof BotTeamInvitesRevokeInvite>
export type BotTeamInvitesRevokeMemberParams = z.infer<typeof BotTeamInvitesRevokeMember>
