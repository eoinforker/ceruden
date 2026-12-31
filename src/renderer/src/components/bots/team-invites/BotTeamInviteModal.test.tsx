// @vitest-environment happy-dom
// UI tests for the Share invite link modal, role badge banner, and viewer read-only chat/approval UX.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import {
  readWebTeamInviteSession,
  setWebTeamInviteSession,
  updateWebTeamInviteSessionFromResult
} from '@/web/pairing/web-team-invite-session'
import { decideWebPairingStartup } from '@/web/pairing/web-pairing'
import { encodePairingOffer } from '../../../../../shared/remote-runtime/pairing/pairing'
import { WebTeamInviteRoleBanner } from '@/web/pairing/WebTeamInviteRoleBanner'
import { NativeChatComposer } from '@/components/native-chat/composer/NativeChatComposer'
import { NativeChatApprovalActions } from '@/components/native-chat/prompts/NativeChatApprovalActions'
import { BotTeamInviteModal } from './BotTeamInviteModal'

const { listBotTeamInvites, createBotTeamInvite, revokeBotTeamInvite, revokeBotTeamInviteMember } =
  vi.hoisted(() => ({
    listBotTeamInvites: vi.fn(),
    createBotTeamInvite: vi.fn(),
    revokeBotTeamInvite: vi.fn(),
    revokeBotTeamInviteMember: vi.fn()
  }))

vi.mock('./bot-team-invites-rpc', () => ({
  listBotTeamInvites,
  createBotTeamInvite,
  revokeBotTeamInvite,
  revokeBotTeamInviteMember
}))

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: BotTeamInviteModal only reads id, name, and hostId from Bot in this test.
const bot = {
  id: 'bot-1',
  name: 'Atlas',
  hostId: 'local'
} as unknown as Bot

const FIXED_CREATED_AT = 1_700_000_000_000
const FIXED_EXPIRES_AT = 1_700_086_400_000

afterEach(() => {
  cleanup()
  setWebTeamInviteSession(null)
  listBotTeamInvites.mockReset()
  createBotTeamInvite.mockReset()
  revokeBotTeamInvite.mockReset()
  revokeBotTeamInviteMember.mockReset()
})

describe('BotTeamInviteModal', () => {
  it('generates an invite link with chosen role/expiry/single-use and supports 1-click revoke', async () => {
    listBotTeamInvites.mockResolvedValue({
      ok: true,
      data: {
        invites: [
          {
            inviteId: 'inv-existing',
            botId: 'bot-1',
            role: 'chats',
            label: 'QA pass',
            createdAt: FIXED_CREATED_AT,
            expiresAt: FIXED_EXPIRES_AT,
            maxUses: 1,
            useCount: 0,
            revokedAt: null,
            status: 'active'
          }
        ],
        members: [
          {
            memberId: 'mem-1',
            inviteId: 'inv-existing',
            botId: 'bot-1',
            displayName: 'Maya',
            role: 'viewer',
            joinedAt: FIXED_CREATED_AT,
            revokedAt: null,
            deviceId: 'dev-1'
          }
        ]
      }
    })
    createBotTeamInvite.mockResolvedValue({
      ok: true,
      data: {
        invite: {
          inviteId: 'inv-new',
          botId: 'bot-1',
          role: 'collaborator',
          createdAt: FIXED_CREATED_AT,
          expiresAt: FIXED_EXPIRES_AT,
          maxUses: null,
          useCount: 0,
          revokedAt: null,
          status: 'active'
        },
        inviteToken: 'cti_secret',
        pairingUrl: 'ceruden://pair?code=abc',
        webClientUrl: 'http://127.0.0.1:6768/web-index.html#pairing=abc',
        endpoint: 'ws://127.0.0.1:6768',
        relayAttached: true
      }
    })
    revokeBotTeamInvite.mockResolvedValue({
      ok: true,
      data: {
        invite: {
          inviteId: 'inv-existing',
          botId: 'bot-1',
          role: 'chats',
          createdAt: FIXED_CREATED_AT,
          expiresAt: FIXED_EXPIRES_AT,
          maxUses: 1,
          useCount: 0,
          revokedAt: FIXED_CREATED_AT + 1000,
          status: 'revoked'
        }
      }
    })
    revokeBotTeamInviteMember.mockResolvedValue({
      ok: true,
      data: {
        member: {
          memberId: 'mem-1',
          inviteId: 'inv-existing',
          botId: 'bot-1',
          displayName: 'Maya',
          role: 'viewer',
          joinedAt: FIXED_CREATED_AT,
          revokedAt: FIXED_CREATED_AT + 1000,
          deviceId: 'dev-1'
        }
      }
    })

    render(<BotTeamInviteModal bot={bot} onClose={() => {}} />)
    expect(await screen.findByText('QA pass')).toBeTruthy()
    expect(screen.getByText('Maya')).toBeTruthy()

    // Select Collaborator, 7 days, multi-use, and generate link.
    fireEvent.click(screen.getByRole('radio', { name: /Collaborator/ }))
    fireEvent.click(screen.getByRole('button', { name: '7 days' }))
    fireEvent.click(screen.getByRole('switch', { name: 'Single-use link' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Generate invite link' }))
    })
    expect(createBotTeamInvite).toHaveBeenCalledWith(bot, {
      role: 'collaborator',
      expiryPreset: '7d',
      singleUse: false,
      label: ''
    })
    expect(screen.getByText('http://127.0.0.1:6768/web-index.html#pairing=abc')).toBeTruthy()

    // 1-click revoke on member & invite.
    const revokeButtons = screen.getAllByRole('button', { name: 'Revoke' })
    await act(async () => {
      fireEvent.click(revokeButtons.at(-1)!)
    })
    expect(revokeBotTeamInviteMember).toHaveBeenCalledWith(bot, 'mem-1')

    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Revoke' })[1]!)
    })
    expect(revokeBotTeamInvite).toHaveBeenCalledWith(bot, 'inv-existing')
  })
})

describe('Browser joined view role badge & viewer read-only UX', () => {
  it('renders role badge for viewer, chats, collaborator, and hides composer & approval buttons for viewer', () => {
    setWebTeamInviteSession({
      botId: 'bot-1',
      botName: 'Atlas',
      role: 'viewer',
      memberId: 'mem-1',
      inviteId: 'inv-1',
      displayName: 'Viewer 1'
    })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: read-only viewer early-returns before rendering NativeChatComposerPane.
    const composerProps = { paneKey: 'p1' } as unknown as Parameters<typeof NativeChatComposer>[0]
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal approval payload supplying options for NativeChatApprovalActions.
    const approval = {
      id: 'a1',
      kind: 'approval',
      title: 'Run shell',
      options: [{ id: 'o1', label: 'Allow', send: 'allow' }]
    } as unknown as Parameters<typeof NativeChatApprovalActions>[0]['approval']
    const { unmount } = render(
      <>
        <WebTeamInviteRoleBanner />
        <NativeChatComposer {...composerProps} />
        <NativeChatApprovalActions
          approval={approval}
          url={null}
          declineWords={undefined}
          quiet={false}
          joined={false}
          stacked={false}
          wrapOptions={false}
          renderOption={(opt) => <button key={opt.send}>{opt.label}</button>}
          details={null}
        />
      </>
    )

    expect(screen.getByText('Viewing')).toBeTruthy()
    expect(screen.getByText(/Atlas/)).toBeTruthy()
    expect(screen.getByText(/Viewing read-only — you cannot send messages/)).toBeTruthy()
    expect(screen.getByText(/Viewing read-only — approvals are disabled/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Allow' })).toBeNull()
    unmount()

    setWebTeamInviteSession({
      botId: 'bot-1',
      botName: 'Atlas',
      role: 'chats',
      memberId: 'mem-2',
      inviteId: 'inv-2',
      displayName: 'Guest 1'
    })
    const { rerender } = render(<WebTeamInviteRoleBanner />)
    expect(screen.getByText('Chats')).toBeTruthy()

    act(() => {
      setWebTeamInviteSession({
        botId: 'bot-1',
        botName: 'Atlas',
        role: 'collaborator',
        memberId: 'mem-3',
        inviteId: 'inv-3',
        displayName: 'Collab 1'
      })
    })
    rerender(<WebTeamInviteRoleBanner />)
    expect(screen.getByText('Collaborator')).toBeTruthy()
  })

  it('preserves teamInviteSession across non-status RPCs and routes teamInvite links through WebConnect', () => {
    const viewerSession = {
      botId: 'bot-1',
      botName: 'Atlas',
      role: 'viewer' as const,
      memberId: 'mem-1',
      inviteId: 'inv-1',
      displayName: 'Viewer 1'
    }
    setWebTeamInviteSession(viewerSession)
    // Ordinary RPC replies must not wipe the active invite role.
    updateWebTeamInviteSessionFromResult({ files: ['README.md'] })
    expect(readWebTeamInviteSession()).toEqual(viewerSession)
    // A status.get reply without teamInviteSession clears it.
    updateWebTeamInviteSessionFromResult({ deviceScope: 'runtime', graphStatus: 'ready' })
    expect(readWebTeamInviteSession()).toBeNull()

    const inviteUrl = encodePairingOffer({
      v: 2,
      endpoint: 'ws://127.0.0.1:6768',
      deviceToken: `cti_${'a'.repeat(48)}`,
      publicKeyB64: Buffer.alloc(32, 7).toString('base64'),
      scope: 'runtime',
      teamInvite: { botId: 'bot-1', role: 'viewer', botName: 'Atlas' }
    })
    expect(
      decideWebPairingStartup({ initialPairingInput: inviteUrl, storedEnvironment: null })
    ).toEqual({
      kind: 'show-connect',
      initialPairingInput: inviteUrl
    })
  })
})
