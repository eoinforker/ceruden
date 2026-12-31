// Security boundary tests for account-free role-based team invites (`viewer` | `chats` | `collaborator`).
import { describe, expect, it } from 'vitest'
import { ALL_RPC_METHODS } from '../../runtime/rpc/methods/rpc-method-registry'
import {
  denyRpcMethodForCaller,
  type BotShareCallerScope
} from '../../runtime/rpc/callers/rpc-caller-scope'
import { teammateMethodClass } from './teammate-rules'
import {
  isTeammateViewerMethodAllowed,
  TEAMMATE_VIEWER_READ_ONLY_METHODS
} from './teammate-viewer-rules'
import { admitTeammateCall } from './teammate-call-admission'
import { teamInviteCallerScopeOf } from '../../runtime/rpc/server/pairing/device-principal'
import type { RpcContext, RpcMethod } from '../../runtime/rpc/core'
import type { StoredTeamInviteMember } from '../../runtime/rpc/server/pairing/team-invite-store-schema'

const BY_NAME = new Map<string, (typeof ALL_RPC_METHODS)[number]>(
  ALL_RPC_METHODS.map((method) => [method.name, method])
)

const VIEWER_SCOPE: BotShareCallerScope = {
  kind: 'bot-share',
  botId: 'bot-1',
  accountId: 'invite-member:m1',
  role: 'viewer',
  inviteId: 'inv-1',
  displayName: 'Viewer 1',
  workspaceTier: true
}

const CHATS_SCOPE: BotShareCallerScope = {
  kind: 'bot-share',
  botId: 'bot-1',
  accountId: 'invite-member:m2',
  role: 'chats',
  inviteId: 'inv-2',
  displayName: 'Guest 1'
}

const COLLABORATOR_SCOPE: BotShareCallerScope = {
  kind: 'bot-share',
  botId: 'bot-1',
  accountId: 'invite-member:m3',
  role: 'collaborator',
  inviteId: 'inv-3',
  displayName: 'Collaborator 1',
  workspaceTier: true
}

const FORBIDDEN_FOR_VIEWER = [
  // Chat sends, session mutations, and approvals
  'agentSession.send',
  'agentSession.sendRecorded',
  'agentSession.create',
  'agentSession.respondToApproval',
  'agentSession.respondToQuestion',
  'agentSession.approveAutoReviewDenial',
  'agentSession.cancel',
  'agentSession.delete',
  'agentSession.rename',
  'agentSession.rewind',
  'agentSession.setOption',
  'agentSession.queuedMessageSend',
  'agentSession.queuedMessageDelete',
  'bots.session.start',
  'bots.chat.open',
  'bots.chat.reset',
  'bots.update',
  'bots.offer.answer',
  'bots.items.owner.comment',
  'bots.items.owner.mark',
  // Terminal mutations and interactive input
  'terminal.send',
  'terminal.create',
  'terminal.openInputSession',
  'terminal.close',
  'terminal.closeAll',
  'terminal.stop',
  'terminal.sleep',
  'terminal.split',
  'terminal.rename',
  'terminal.multiplex',
  'terminal.updateViewport',
  'terminal.setViewerColors',
  // File and git mutations
  'files.write',
  'files.writeBase64',
  'files.createFile',
  'files.createDir',
  'files.delete',
  'files.rename',
  'files.copy',
  'files.open',
  'markdown.saveTab',
  'git.commit',
  'git.stage',
  'git.unstage',
  'git.push',
  'git.pull',
  'git.checkout',
  'git.discard',
  'git.createBranch',
  // Browser interactions, worktree, orchestration, and admin methods
  'browser.click',
  'browser.fill',
  'browser.eval',
  'browser.goto',
  'browser.tabCreate',
  'browser.tabClose',
  'worktree.create',
  'worktree.rm',
  'worktree.archive',
  'worktree.sleep',
  'orchestration.run',
  'orchestration.workerStart',
  'orchestration.workerTerminalUserInput',
  'workspacePorts.kill',
  'session.tabs.activate',
  'session.tabs.close',
  'session.tabs.createTerminal',
  'bots.teamInvites.create',
  'bots.teamInvites.list',
  'bots.teamInvites.revokeInvite',
  'bots.teamInvites.revokeMember',
  'bots.teamShares.add',
  'pairing.createOffer',
  'settings.update'
] as const

const ALLOWED_FOR_VIEWER = [
  'status.get',
  'bots.list',
  'bots.chats',
  'bots.chatTree',
  'agentSession.history',
  'agentSession.item',
  'agentSession.subscribe',
  'git.status',
  'git.diff',
  'git.history',
  'files.list',
  'files.read',
  'files.readPreview',
  'terminal.list',
  'terminal.read',
  'terminal.subscribe',
  'session.readTerminalScrollback',
  'browser.tabList',
  'browser.screenshot',
  'worktree.list',
  'session.tabs.list'
] as const

describe('viewer role fail-closed admission', () => {
  it('only allowlists registered methods that are not refused by teammate-method-classes.json', () => {
    for (const name of TEAMMATE_VIEWER_READ_ONLY_METHODS) {
      expect(BY_NAME.has(name), `unregistered viewer method: ${name}`).toBe(true)
      expect(teammateMethodClass(name), `viewer method must not be refused: ${name}`).not.toBe(
        'refused'
      )
      expect(isTeammateViewerMethodAllowed(name)).toBe(true)
    }
  })

  it('denies every mutation, send, approval, terminal write, file edit, git write, and admin RPC', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: admitTeammateCall only reads runtime.bots.list and namesTeammateHome in this unit test.
    const fakeContext = {
      runtime: {
        bots: { list: () => [] },
        namesTeammateHome: async () => false
      }
    } as unknown as RpcContext

    for (const name of FORBIDDEN_FOR_VIEWER) {
      const method = BY_NAME.get(name)
      expect(method, `expected registered method ${name}`).toBeDefined()
      const denial = denyRpcMethodForCaller(VIEWER_SCOPE, name, method?.permission, method?.share)
      expect(denial, `viewer must be denied at denyRpcMethodForCaller for ${name}`).not.toBeNull()

      const admitted = await admitTeammateCall(fakeContext, VIEWER_SCOPE, {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: registered method entry structurally matches RpcMethod for admission checks.
        method: method as unknown as RpcMethod,
        params: {}
      })
      expect(
        'refusal' in admitted,
        `viewer must fail closed at admitTeammateCall for ${name}`
      ).toBe(true)
    }
  })

  it('refuses unknown / newly added methods fail-closed for viewers', () => {
    expect(isTeammateViewerMethodAllowed('brandNew.dangerousMutation')).toBe(false)
    expect(
      denyRpcMethodForCaller(VIEWER_SCOPE, 'brandNew.dangerousMutation', 'workspace', 'not-shared')
    ).not.toBeNull()
  })

  it('admits read-only observation methods for viewers', () => {
    for (const name of ALLOWED_FOR_VIEWER) {
      const method = BY_NAME.get(name)
      expect(method, `expected registered method ${name}`).toBeDefined()
      expect(
        denyRpcMethodForCaller(VIEWER_SCOPE, name, method?.permission, method?.share)
      ).toBeNull()
    }
  })
})

describe('chats vs collaborator role scope enforcement', () => {
  const memberOf = (role: StoredTeamInviteMember['role']): StoredTeamInviteMember => ({
    memberId: 'm-1',
    inviteId: 'inv-1',
    botId: 'bot-1',
    displayName: 'Alex',
    role,
    deviceId: 'dev-1',
    sessionTokenHash: '0'.repeat(64),
    joinedAt: 1000,
    revokedAt: null
  })

  it('stamps authoritative workspaceTier strictly from host role and never escalates chats', () => {
    expect(teamInviteCallerScopeOf(memberOf('chats')).workspaceTier).toBeUndefined()
    expect(teamInviteCallerScopeOf(memberOf('collaborator')).workspaceTier).toBe(true)
    expect(teamInviteCallerScopeOf(memberOf('viewer')).role).toBe('viewer')
  })

  it('blocks chats role from workspace/terminal/file/git mutations while allowing shared chat RPCs', () => {
    for (const blocked of [
      'terminal.send',
      'files.write',
      'git.commit',
      'worktree.create',
      'bots.teamInvites.create'
    ]) {
      const m = BY_NAME.get(blocked)!
      expect(denyRpcMethodForCaller(CHATS_SCOPE, blocked, m.permission, m.share)).not.toBeNull()
    }
    for (const allowed of [
      'bots.list',
      'agentSession.send',
      'agentSession.history',
      'pairing.registerDeviceKey'
    ]) {
      const m = BY_NAME.get(allowed)!
      expect(denyRpcMethodForCaller(CHATS_SCOPE, allowed, m.permission, m.share)).toBeNull()
    }
  })

  it('allows collaborator workspace RPCs while strictly refusing invite admin and host settings RPCs', () => {
    for (const allowed of [
      'terminal.send',
      'files.write',
      'git.diff',
      'worktree.list',
      'agentSession.send'
    ]) {
      const m = BY_NAME.get(allowed)!
      expect(denyRpcMethodForCaller(COLLABORATOR_SCOPE, allowed, m.permission, m.share)).toBeNull()
    }
    for (const refused of [
      'bots.teamInvites.create',
      'bots.teamInvites.revokeInvite',
      'bots.teamShares.add',
      'pairing.createOffer',
      'settings.update'
    ]) {
      const m = BY_NAME.get(refused)!
      expect(
        denyRpcMethodForCaller(COLLABORATOR_SCOPE, refused, m.permission, m.share)
      ).not.toBeNull()
    }
  })
})
