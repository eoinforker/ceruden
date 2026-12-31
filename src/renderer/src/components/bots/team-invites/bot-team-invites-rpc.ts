// Typed RPC client helpers for account-free role-based team invite links.
// Errors are returned as discriminated results so React components stay free of try/finally blocks.
import { callBotRpc, type BotRef } from '@/lib/bot-hosts'
import type {
  TeamInviteCreateResult,
  TeamInviteExpiryPreset,
  TeamInviteListResult,
  TeamInviteMemberSummary,
  TeamInviteRole,
  TeamInviteSummary
} from '../../../../../shared/bots/team-invites'

export type TeamInviteRpcOutcome<T> = { ok: true; data: T } | { ok: false; error: string }

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim() ? error.message.trim() : fallback
}

export async function listBotTeamInvites(
  bot: BotRef
): Promise<TeamInviteRpcOutcome<TeamInviteListResult>> {
  try {
    const data = await callBotRpc<TeamInviteListResult>(bot, 'bots.teamInvites.list', {
      botId: bot.id
    })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: errorMessage(error, 'Could not load invite links.') }
  }
}

export async function createBotTeamInvite(
  bot: BotRef,
  input: {
    role: TeamInviteRole
    expiryPreset: TeamInviteExpiryPreset
    singleUse: boolean
    label?: string
  }
): Promise<TeamInviteRpcOutcome<TeamInviteCreateResult>> {
  try {
    const trimmedLabel = input.label?.trim()
    const data = await callBotRpc<TeamInviteCreateResult>(bot, 'bots.teamInvites.create', {
      botId: bot.id,
      role: input.role,
      expiryPreset: input.expiryPreset,
      singleUse: input.singleUse,
      ...(trimmedLabel ? { label: trimmedLabel } : {})
    })
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: errorMessage(error, 'Could not create invite link.') }
  }
}

export async function revokeBotTeamInvite(
  bot: BotRef,
  inviteId: string
): Promise<TeamInviteRpcOutcome<{ invite: TeamInviteSummary | null }>> {
  try {
    const data = await callBotRpc<{ invite: TeamInviteSummary | null }>(
      bot,
      'bots.teamInvites.revokeInvite',
      { botId: bot.id, inviteId }
    )
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: errorMessage(error, 'Could not revoke invite link.') }
  }
}

export async function revokeBotTeamInviteMember(
  bot: BotRef,
  memberId: string
): Promise<TeamInviteRpcOutcome<{ member: TeamInviteMemberSummary | null }>> {
  try {
    const data = await callBotRpc<{ member: TeamInviteMemberSummary | null }>(
      bot,
      'bots.teamInvites.revokeMember',
      { botId: bot.id, memberId }
    )
    return { ok: true, data }
  } catch (error) {
    return { ok: false, error: errorMessage(error, 'Could not revoke teammate access.') }
  }
}
