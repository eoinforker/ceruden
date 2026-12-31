// Lifecycle, token hashing, atomic single-use, expiry, and revocation tests for TeamInviteStore.
import { generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  inviteMemberAccountId,
  TEAM_INVITE_EXPIRY_MS
} from '../../../../../shared/bots/team-invites'
import { BOT_TEAM_INVITES_FILENAME } from './mobile-pairing-files'
import { TeamInviteStore } from './team-invite-store'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ceruden-team-invites-'))
  tempDirs.push(dir)
  return dir
}

function mintEd25519PublicKeyB64(): string {
  const { publicKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  return Buffer.from(raw).toString('base64')
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('TeamInviteStore security & lifecycle', () => {
  it('stores only SHA-256 token hashes on disk and never writes plaintext secrets', async () => {
    const dir = makeTempDir()
    const clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )

    const { invite, inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'viewer',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['24h'],
      maxUses: 1,
      label: 'Design review'
    })

    const diskAfterCreate = readFileSync(join(dir, BOT_TEAM_INVITES_FILENAME), 'utf-8')
    expect(diskAfterCreate).not.toContain(inviteToken)
    expect(diskAfterCreate).toContain(invite.inviteId)

    const redeemed = await store.redeemInvite({ token: inviteToken, displayName: 'Maya' })
    expect(redeemed.ok).toBe(true)
    if (!redeemed.ok) {
      return
    }
    const diskAfterRedeem = readFileSync(join(dir, BOT_TEAM_INVITES_FILENAME), 'utf-8')
    expect(diskAfterRedeem).not.toContain(inviteToken)
    expect(diskAfterRedeem).not.toContain(redeemed.sessionToken)

    // Tampered token (1 character flipped) fails constant-time check.
    const flipped = `${redeemed.sessionToken.slice(0, -1)}${redeemed.sessionToken.endsWith('0') ? '1' : '0'}`
    expect(store.authenticateTokenSync(flipped)).toBeNull()
    expect(store.authenticateTokenSync(redeemed.sessionToken)?.member.memberId).toBe(
      redeemed.member.memberId
    )
  })

  it('enforces atomic single-use consumption even under concurrent redemptions', async () => {
    const dir = makeTempDir()
    const clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )

    const { inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'chats',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['1h'],
      maxUses: 1
    })

    const [first, second] = await Promise.all([
      store.redeemInvite({ token: inviteToken, displayName: 'Alice' }),
      store.redeemInvite({ token: inviteToken, displayName: 'Bob' })
    ])
    const successes = [first, second].filter((r) => r.ok)
    const failures = [first, second].filter((r) => !r.ok)
    expect(successes).toHaveLength(1)
    expect(failures).toHaveLength(1)
    expect(failures[0]).toEqual({ ok: false, reason: 'invite_exhausted' })
  })

  it('enforces expiry for 1h / 24h / 7d presets using injected clock', async () => {
    const dir = makeTempDir()
    let clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )

    const { invite, inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'collaborator',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['1h'],
      maxUses: null
    })
    expect(invite.expiresAt).toBe(clock + TEAM_INVITE_EXPIRY_MS['1h'])
    expect(store.listForBot('bot-1').invites[0]?.status).toBe('active')

    clock += TEAM_INVITE_EXPIRY_MS['1h']
    expect(store.listForBot('bot-1').invites[0]?.status).toBe('expired')
    expect(await store.redeemInvite({ token: inviteToken })).toEqual({
      ok: false,
      reason: 'invite_expired'
    })
    expect(store.authenticateTokenSync(inviteToken)).toBeNull()
  })

  it('immediately invalidates both pending invites AND active redeemed member sessions on revokeInvite', async () => {
    const dir = makeTempDir()
    let clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )
    const relayBinding = {
      relayHostId: 'host-1',
      relayDeviceId: 'relay-inv-1',
      ownerIdentityKey: 'owner-1',
      inviteExpiresAt: clock + 600_000
    }

    const { invite, inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'collaborator',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['7d'],
      maxUses: null,
      relayDeviceId: 'relay-inv-1',
      relayBinding
    })
    const pubKey = mintEd25519PublicKeyB64()
    const joined = await store.redeemInvite({
      token: inviteToken,
      displayName: 'Sam',
      devicePublicKeyB64: pubKey
    })
    expect(joined.ok).toBe(true)
    if (!joined.ok) {
      return
    }
    const grant = {
      botId: 'bot-1',
      accountId: inviteMemberAccountId(joined.member.memberId),
      inviteId: invite.inviteId
    }
    expect(store.resolveAuthenticatedMember(joined.deviceId, grant)).not.toBeNull()
    expect(store.lookupDeviceKey(joined.deviceId).kind).toBe('found')
    expect(store.activeRelayBindings()).toHaveLength(1)

    clock += 10_000
    const revoked = await store.revokeInvite('bot-1', invite.inviteId)
    expect(revoked.invite?.status).toBe('revoked')
    expect(revoked.revokedDeviceIds).toContain(joined.deviceId)
    expect(revoked.revokedDeviceIds).toContain('relay-inv-1')
    expect(revoked.revokedRelayBindings).toEqual([relayBinding])

    // Both pending invite AND active redeemed session fail immediately!
    expect(await store.redeemInvite({ token: inviteToken })).toEqual({
      ok: false,
      reason: 'invite_revoked'
    })
    expect(store.authenticateTokenSync(joined.sessionToken)).toBeNull()
    expect(store.resolveAuthenticatedMember(joined.deviceId, grant)).toBeNull()
    expect(store.lookupDeviceKey(joined.deviceId)).toEqual({ kind: 'refused' })
    expect(store.activeRelayBindings()).toHaveLength(0)
  })

  it('revokes an individual member without disturbing sibling members on a multi-use invite', async () => {
    const dir = makeTempDir()
    const clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )

    const { inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'viewer',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['24h'],
      maxUses: null
    })
    const m1 = await store.redeemInvite({ token: inviteToken, displayName: 'One' })
    const m2 = await store.redeemInvite({ token: inviteToken, displayName: 'Two' })
    expect(m1.ok && m2.ok).toBe(true)
    if (!m1.ok || !m2.ok) {
      return
    }

    const revoked = await store.revokeMember('bot-1', m1.member.memberId)
    expect(revoked.revokedDeviceId).toBe(m1.deviceId)
    expect(store.authenticateTokenSync(m1.sessionToken)).toBeNull()
    expect(store.authenticateTokenSync(m2.sessionToken)?.member.memberId).toBe(m2.member.memberId)
  })

  it('persists device-key registration and rotated session tokens across reload from disk', async () => {
    const dir = makeTempDir()
    const clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )

    const { inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'viewer',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['24h'],
      maxUses: 1
    })
    const joined = await store.redeemInvite({ token: inviteToken })
    expect(joined.ok).toBe(true)
    if (!joined.ok) {
      return
    }

    const pubKey = mintEd25519PublicKeyB64()
    const updated = await store.registerMemberDeviceKey(joined.deviceId, pubKey, 'Firefox macOS')
    expect(updated?.displayName).toBe('Firefox macOS')

    const rotatedToken = 'a'.repeat(48)
    expect(await store.exchangeMemberSessionToken(joined.deviceId, rotatedToken)).toBe(true)

    const reloaded = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )
    await reloaded.whenLoaded()
    expect(reloaded.lookupDeviceKey(joined.deviceId).kind).toBe('found')
    expect(reloaded.authenticateTokenSync(joined.sessionToken)).toBeNull()
    expect(reloaded.authenticateTokenSync(rotatedToken)?.member.displayName).toBe('Firefox macOS')
  })

  it('keeps standing Relay demand for active redeemed members after single-use redemption and invite expiry', async () => {
    const dir = makeTempDir()
    let clock = 1_700_000_000_000
    const store = new TeamInviteStore(
      dir,
      (id) => id === 'bot-1',
      () => clock
    )
    const relayBinding = {
      relayHostId: 'host-1',
      relayDeviceId: 'relay-single-1',
      ownerIdentityKey: 'owner-1',
      inviteExpiresAt: clock + 60_000
    }
    const { inviteToken } = await store.createInvite({
      botId: 'bot-1',
      role: 'viewer',
      expiresInMs: TEAM_INVITE_EXPIRY_MS['1h'],
      maxUses: 1,
      relayDeviceId: 'relay-single-1',
      relayBinding
    })
    const joined = await store.redeemInvite({ token: inviteToken, displayName: 'Viewer' })
    expect(joined.ok).toBe(true)
    if (!joined.ok) {
      return
    }
    clock += TEAM_INVITE_EXPIRY_MS['1h'] + 60_000
    expect(store.activeRelayBindings()).toEqual([
      {
        relayBinding: {
          relayHostId: 'host-1',
          relayDeviceId: 'relay-single-1',
          ownerIdentityKey: 'owner-1'
        }
      }
    ])
    await store.revokeMember('bot-1', joined.member.memberId)
    expect(store.activeRelayBindings()).toEqual([])
  })
})
