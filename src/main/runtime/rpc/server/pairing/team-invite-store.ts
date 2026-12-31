// Account-free role-based team invite & member store persisted to bot-team-invites.json.
// Never stores plaintext invite tokens or session secrets on disk (SHA-256 + timingSafeEqual).
import { join } from 'node:path'
import type {
  TeamInviteMemberSummary,
  TeamInviteRedeemFailureReason,
  TeamInviteSummary
} from '../../../../../shared/bots/team-invites'
import { isDevicePublicKeyB64 } from '../../../../../shared/remote-runtime/pairing/device-key-proof'
import type { RelayDeviceBinding } from '../../../mobile-cloud-relay/pairing/relay-revoke-outbox'
import { BOT_TEAM_INVITES_FILENAME } from './mobile-pairing-files'
import { loadTeamInviteStoreFileAsync, writeTeamInviteStoreFileAsync } from './team-invite-store-io'
import {
  buildNewTeamInviteRecord,
  planRevokeBotInvites,
  planRevokeTeamInvite,
  planRevokeTeamInviteMember,
  planTeamInviteRedemption,
  type TeamInviteMemberRevokeResult,
  type TeamInviteRevokeResult
} from './team-invite-store-ops'
import {
  collectActiveTeamInviteRelayBindings,
  findActiveMemberBySessionToken,
  isInviteMemberActive,
  listBotTeamInvites,
  matchesInviteRelayDevice,
  resolveAuthenticatedInviteMember,
  type TeamInviteQueryState
} from './team-invite-store-queries'
import {
  hashTeamInviteToken,
  sanitizeInviteDisplayName,
  toTeamInviteMemberSummary,
  type StoredTeamInvite,
  type StoredTeamInviteMember
} from './team-invite-store-schema'

export type { TeamInviteMemberRevokeResult, TeamInviteRevokeResult }

export type TeamInviteDeviceKeyLookup =
  | { kind: 'found'; member: StoredTeamInviteMember; devicePublicKeyB64: string }
  | { kind: 'unknown' }
  | { kind: 'refused' }
  | { kind: 'unavailable' }

export type TeamInviteRedeemResult =
  | { ok: true; member: TeamInviteMemberSummary; sessionToken: string; deviceId: string }
  | { ok: false; reason: TeamInviteRedeemFailureReason }

export class TeamInviteStore {
  private readonly path: string
  private invites: StoredTeamInvite[] = []
  private members: StoredTeamInviteMember[] = []
  private unparsedInvites: unknown[] = []
  private unparsedMembers: unknown[] = []
  private unreadable = false
  private doubtful = false
  private readonly ready: Promise<void>
  private writing: Promise<void> = Promise.resolve()

  constructor(
    userDataPath: string,
    private readonly botExists: (botId: string) => boolean,
    private readonly now: () => number = () => Date.now()
  ) {
    this.path = join(userDataPath, BOT_TEAM_INVITES_FILENAME)
    this.ready = loadTeamInviteStoreFileAsync(this.path, this.now).then((loaded) => {
      // Merge disk rows with any invites/members added before initial async load settled.
      const seenInvites = new Set(this.invites.map((entry) => entry.inviteId))
      const seenMembers = new Set(this.members.map((entry) => entry.memberId))
      this.invites = [
        ...loaded.invites.filter((i) => !seenInvites.has(i.inviteId)),
        ...this.invites
      ]
      this.members = [
        ...loaded.members.filter((m) => !seenMembers.has(m.memberId)),
        ...this.members
      ]
      this.unparsedInvites = loaded.unparsedInvites
      this.unparsedMembers = loaded.unparsedMembers
      this.unreadable = loaded.unreadable
      this.doubtful = loaded.doubtful
    })
  }

  whenLoaded(): Promise<void> {
    return this.ready
  }

  async createInvite(
    input: Omit<Parameters<typeof buildNewTeamInviteRecord>[0], 'now'>
  ): Promise<{ invite: TeamInviteSummary; inviteToken: string }> {
    await this.ready
    if (!this.botExists(input.botId)) {
      throw new Error('bot_not_found')
    }
    const created = buildNewTeamInviteRecord({ ...input, now: this.now() })
    this.invites = [...this.invites, created.record]
    await this.persist()
    return { invite: created.summary, inviteToken: created.inviteToken }
  }

  listForBot(botId: string): { invites: TeamInviteSummary[]; members: TeamInviteMemberSummary[] } {
    return listBotTeamInvites(this.queryState(), botId, this.now())
  }

  async redeemInvite(input: {
    token: string
    displayName?: string
    devicePublicKeyB64?: string
  }): Promise<TeamInviteRedeemResult> {
    await this.ready
    if (this.unreadable) {
      return { ok: false, reason: 'store_unavailable' }
    }
    const planned = planTeamInviteRedemption({
      invites: this.invites,
      members: this.members,
      now: this.now(),
      botExists: this.botExists,
      ...input
    })
    if (!planned.ok) {
      return planned
    }
    this.invites = planned.invites
    this.members = planned.members
    await this.persist()
    return {
      ok: true,
      member: toTeamInviteMemberSummary(planned.member),
      sessionToken: planned.sessionToken,
      deviceId: planned.member.deviceId
    }
  }

  /** Synchronous E2EE token auth: resolves an active member session token, else atomically redeems a valid invite. */
  authenticateTokenSync(
    token: string,
    relayDeviceId?: string
  ): { kind: 'member' | 'redeemed'; member: StoredTeamInviteMember } | null {
    if (this.unreadable) {
      return null
    }
    const existing = findActiveMemberBySessionToken(this.queryState(), token, relayDeviceId)
    if (existing) {
      return { kind: 'member', member: existing }
    }
    const planned = planTeamInviteRedemption({
      invites: this.invites,
      members: this.members,
      token,
      now: this.now(),
      botExists: this.botExists,
      relayDeviceId
    })
    if (!planned.ok) {
      return null
    }
    this.invites = planned.invites
    this.members = planned.members
    void this.persist().catch((error) => {
      console.error('[team-invites] Failed to persist redeemed invite:', error)
    })
    return { kind: 'redeemed', member: planned.member }
  }

  lookupDeviceKey(deviceId: string, relayDeviceId?: string): TeamInviteDeviceKeyLookup {
    if (this.unreadable) {
      return { kind: 'unavailable' }
    }
    const member = this.members.find((entry) => entry.deviceId === deviceId)
    if (!member) {
      return this.doubtful ? { kind: 'unavailable' } : { kind: 'unknown' }
    }
    if (!member.devicePublicKeyB64) {
      return { kind: 'unknown' }
    }
    if (
      !isInviteMemberActive(this.queryState(), member) ||
      !matchesInviteRelayDevice(this.invites, member, relayDeviceId)
    ) {
      return { kind: 'refused' }
    }
    return { kind: 'found', member, devicePublicKeyB64: member.devicePublicKeyB64 }
  }

  resolveAuthenticatedMember(
    deviceId: string,
    grant: { botId: string; accountId: string; inviteId?: string }
  ): StoredTeamInviteMember | null {
    return resolveAuthenticatedInviteMember(this.queryState(), deviceId, grant)
  }

  getMemberByDeviceId(deviceId: string): StoredTeamInviteMember | null {
    return this.members.find((entry) => entry.deviceId === deviceId) ?? null
  }

  async registerMemberDeviceKey(
    deviceId: string,
    devicePublicKeyB64: string,
    displayName?: string
  ): Promise<StoredTeamInviteMember | null> {
    await this.ready
    if (!isDevicePublicKeyB64(devicePublicKeyB64)) {
      throw new Error('invalid_device_key')
    }
    const existing = this.members.find((entry) => entry.deviceId === deviceId)
    if (!existing || !isInviteMemberActive(this.queryState(), existing)) {
      return null
    }
    const sanitizedName = sanitizeInviteDisplayName(displayName)
    const updated: StoredTeamInviteMember = {
      ...existing,
      devicePublicKeyB64,
      ...(sanitizedName ? { displayName: sanitizedName } : {})
    }
    this.members = this.members.map((entry) => (entry.deviceId === deviceId ? updated : entry))
    await this.persist()
    return updated
  }

  async exchangeMemberSessionToken(deviceId: string, nextToken: string): Promise<boolean> {
    await this.ready
    const existing = this.members.find((entry) => entry.deviceId === deviceId)
    if (!existing || !isInviteMemberActive(this.queryState(), existing)) {
      return false
    }
    const updated: StoredTeamInviteMember = {
      ...existing,
      sessionTokenHash: hashTeamInviteToken(nextToken)
    }
    this.members = this.members.map((entry) => (entry.deviceId === deviceId ? updated : entry))
    await this.persist()
    return true
  }

  async revokeInvite(botId: string, inviteId: string): Promise<TeamInviteRevokeResult> {
    await this.ready
    const planned = planRevokeTeamInvite({
      invites: this.invites,
      members: this.members,
      botId,
      inviteId,
      now: this.now()
    })
    if (planned.result.invite) {
      this.invites = planned.invites
      this.members = planned.members
      await this.persist()
    }
    return planned.result
  }

  async revokeMember(botId: string, memberId: string): Promise<TeamInviteMemberRevokeResult> {
    await this.ready
    const planned = planRevokeTeamInviteMember({
      members: this.members,
      botId,
      memberId,
      now: this.now()
    })
    if (planned.result.member) {
      this.members = planned.members
      await this.persist()
    }
    return planned.result
  }

  async revokeBot(
    botId: string
  ): Promise<{ revokedDeviceIds: string[]; revokedRelayBindings: RelayDeviceBinding[] }> {
    await this.ready
    const planned = planRevokeBotInvites({
      invites: this.invites,
      members: this.members,
      botId,
      now: this.now()
    })
    if (planned.changed) {
      this.invites = planned.invites
      this.members = planned.members
      await this.persist()
    }
    return {
      revokedDeviceIds: planned.revokedDeviceIds,
      revokedRelayBindings: planned.revokedRelayBindings
    }
  }

  activeRelayBindings(): readonly { relayBinding?: RelayDeviceBinding }[] {
    return collectActiveTeamInviteRelayBindings(this.queryState(), this.now())
  }

  hasRelayDevice(deviceId: string): boolean {
    return (
      this.invites.some((invite) => invite.relayDeviceId === deviceId) ||
      this.members.some((member) => member.deviceId === deviceId)
    )
  }

  private queryState(): TeamInviteQueryState {
    return { invites: this.invites, members: this.members, botExists: this.botExists }
  }

  private persist(): Promise<void> {
    const write = this.writing.then(async () => {
      await this.ready
      if (this.unreadable) {
        throw new Error(`Cannot read ${this.path}; refusing to overwrite it.`)
      }
      await writeTeamInviteStoreFileAsync(this.path, {
        invites: this.invites,
        members: this.members,
        unparsedInvites: this.unparsedInvites,
        unparsedMembers: this.unparsedMembers
      })
    })
    this.writing = write.catch(() => {})
    return write
  }
}
