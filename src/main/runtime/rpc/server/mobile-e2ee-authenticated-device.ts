import type { DevicePrincipal } from './pairing/device-principal'
import type { BotShareGrant } from './pairing/bot-share-device-store'
import type { TeammateViewAuth } from '../../../../shared/remote-runtime/pairing/teammate-view-auth'
import type { DeviceEntry } from './pairing/device-entry'
import type { TeamInviteRole } from '../../../../shared/bots/team-invites'

export type AuthenticatedBotShare = BotShareGrant & {
  inviteId?: string
  memberId?: string
  role?: TeamInviteRole
}

export type E2EEAuthenticatedDevice = DevicePrincipal & {
  pairingReach?: DeviceEntry['pairingReach']
  // Absent for a keyed row, which never presented a bearer.
  deviceToken?: string
  // A teammate's share device: it reaches this one bot's chats/workspaces (per role) and nothing else.
  botShare?: AuthenticatedBotShare
  // A connection acting in a teammate's workspace (teammate-view-auth.ts).
  teammateView?: TeammateViewAuth
  // A phone paired through another computer: it never names a teammate's workspace.
  parentDeviceId?: string
}
