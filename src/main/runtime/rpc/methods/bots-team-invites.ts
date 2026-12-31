// Owner-only RPC methods for account-free role-based team invite links (no Ceruden Cloud required).
import {
  BotTeamInvitesCreate,
  BotTeamInvitesList,
  BotTeamInvitesRevokeInvite,
  BotTeamInvitesRevokeMember
} from '../../../../shared/rpc-contract/bots-team-invites-params'
import { defineMethod, InvalidArgumentError, type RpcContext } from '../core'
import { ownerOnly } from './bots-caller-gates'

const OWNER_ONLY = 'Only this computer’s owner can manage invite links.'

function requireInviteHost(context: RpcContext) {
  ownerOnly(context, OWNER_ONLY)
  if (context.callerScope?.kind === 'bot-share') {
    throw new InvalidArgumentError(OWNER_ONLY)
  }
  const host = context.runtime.botTeamInvites
  if (!host) {
    throw new InvalidArgumentError('Team invite links require an active runtime server.')
  }
  return host
}

export const BOT_TEAM_INVITES_METHODS = [
  defineMethod({
    name: 'bots.teamInvites.create',
    permission: 'workspace',
    share: 'not-shared',
    params: BotTeamInvitesCreate,
    handler: async (params, context) => {
      const host = requireInviteHost(context)
      return await host.createTeamInvite(params)
    }
  }),
  defineMethod({
    name: 'bots.teamInvites.list',
    permission: 'workspace',
    share: 'not-shared',
    params: BotTeamInvitesList,
    handler: (params, context) => {
      const host = requireInviteHost(context)
      return host.listTeamInvites(params.botId)
    }
  }),
  defineMethod({
    name: 'bots.teamInvites.revokeInvite',
    permission: 'workspace',
    share: 'not-shared',
    params: BotTeamInvitesRevokeInvite,
    handler: async ({ botId, inviteId }, context) => {
      const host = requireInviteHost(context)
      return await host.revokeTeamInvite(botId, inviteId)
    }
  }),
  defineMethod({
    name: 'bots.teamInvites.revokeMember',
    permission: 'workspace',
    share: 'not-shared',
    params: BotTeamInvitesRevokeMember,
    handler: async ({ botId, memberId }, context) => {
      const host = requireInviteHost(context)
      return await host.revokeTeamInviteMember(botId, memberId)
    }
  })
]
