// Security boundary tests for account-free role-based team invites (`viewer` | `chats` | `collaborator`).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ALL_RPC_METHODS } from '../../runtime/rpc/methods/rpc-method-registry'
import {
  denyRpcMethodForCaller,
  type BotShareCallerScope,
  type RpcCallerScope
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
import { CerudenRuntimeService } from '../../runtime/ceruden-runtime'
import { RpcDispatcher } from '../../runtime/rpc/dispatcher'
import { OrchestrationDb } from '../../runtime/orchestration/db/orchestration-db'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { StructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-host'
import { makeTestBot } from '../bot.test-fixture'

const BY_NAME = new Map<string, (typeof ALL_RPC_METHODS)[number]>(
  ALL_RPC_METHODS.map((method) => [method.name, method])
)

const VIEWER_SCOPE: BotShareCallerScope = {
  kind: 'bot-share',
  botId: 'bot-1',
  accountId: 'invite-member:m1',
  role: 'viewer',
  inviteId: 'inv-1',
  displayName: 'Viewer 1'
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

  it('stamps authoritative workspaceTier strictly from host role and never escalates chats or viewer', () => {
    expect(teamInviteCallerScopeOf(memberOf('chats')).workspaceTier).toBeUndefined()
    expect(teamInviteCallerScopeOf(memberOf('viewer')).workspaceTier).toBeUndefined()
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

describe('viewer cross-workspace and cross-bot confinement', () => {
  const SHARED_BOT = makeTestBot({ id: 'bot-shared', folderWorkspaceId: 'home-shared' })
  const OTHER_BOT = makeTestBot({ id: 'bot-other', folderWorkspaceId: 'home-other' })
  const HOME = 'folder:home-shared'
  const OTHER_HOME = 'folder:home-other'
  const WORKER = 'repo-agent::/work/agent-task'
  const OWNERS = 'repo-owner::/work/owner-task'
  const FLOATING = 'floating:float-1'
  const chat = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const BOT_HOME_CHAT = chat(1)
  const BOT_WORKER_CHAT = chat(2)
  const OWNERS_CHAT = chat(3)
  const OTHER_BOT_CHAT = chat(4)

  const VIEWER = teamInviteCallerScopeOf({
    memberId: 'm-view',
    inviteId: 'inv-view',
    botId: SHARED_BOT.id,
    displayName: 'Viewer',
    role: 'viewer',
    deviceId: 'dev-view',
    sessionTokenHash: '0'.repeat(64),
    joinedAt: 1000,
    revokedAt: null
  })

  const cleanups: (() => void)[] = []
  afterEach(() => {
    vi.restoreAllMocks()
    setStructuredAgentSessionHost(null)
    for (const fn of cleanups.splice(0).toReversed()) {
      fn()
    }
  })

  function fake<T>(value: unknown): T {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fake carries only fields read by the dispatcher/admission path.
    return value as T
  }

  function setupHost() {
    const dir = mkdtempSync(join(tmpdir(), 'viewer-confinement-'))
    const homeDir = join(dir, 'home-shared')
    const ownerDir = join(dir, 'owner-folder')
    mkdtempSync(join(dir, 'tmp-'))
    const db = new OrchestrationDb(join(dir, 'orchestration.db'))
    cleanups.push(() => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    })
    writeFileSync(join(dir, 'bot-note.md'), 'hello bot')
    const homePath = dir
    const store = {
      getRepos: () => [
        { id: 'repo-agent', path: '/r/repo-agent', projectGroupId: 'group-agent' },
        { id: 'repo-owner', path: '/r/repo-owner', projectGroupId: 'group-owner' }
      ],
      getRepo: (id: string) =>
        [
          { id: 'repo-agent', path: '/r/repo-agent', projectGroupId: 'group-agent' },
          { id: 'repo-owner', path: '/r/repo-owner', projectGroupId: 'group-owner' }
        ].find((repo) => repo.id === id) ?? null,
      getBots: () => [SHARED_BOT, OTHER_BOT],
      getFolderWorkspaces: () => [
        { id: 'home-shared', projectGroupId: 'group-home', path: homePath, name: 'home-shared' },
        { id: 'home-other', projectGroupId: 'group-other', path: ownerDir, name: 'home-other' },
        { id: 'owner-folder', projectGroupId: 'group-owner', path: ownerDir, name: 'owner-folder' }
      ],
      getAllWorkspaceLineage: () => ({
        [`worktree:${WORKER}`]: {
          childWorkspaceKey: `worktree:${WORKER}`,
          parentWorkspaceKey: HOME,
          origin: 'orchestration',
          capture: 'confirmed',
          createdAt: 1
        }
      }),
      getSettings: () => ({})
    }
    const runtime = new CerudenRuntimeService(fake(store))
    vi.spyOn(
      fake<{ listResolvedWorktreeSnapshot: () => Promise<unknown> }>(runtime),
      'listResolvedWorktreeSnapshot'
    ).mockResolvedValue({
      worktrees: [
        { id: WORKER, repoId: 'repo-agent', path: '/work/agent-task', displayName: WORKER },
        { id: OWNERS, repoId: 'repo-owner', path: '/work/owner-task', displayName: OWNERS }
      ],
      platformByRepoId: new Map()
    })
    vi.spyOn(runtime, 'getOrchestrationDb').mockReturnValue(db)
    vi.spyOn(runtime, 'getExistingOrchestrationDb').mockReturnValue(db)
    vi.spyOn(runtime.bots, 'list').mockReturnValue([SHARED_BOT, OTHER_BOT])
    vi.spyOn(runtime, 'listVisibleRepos').mockReturnValue(fake(store.getRepos()))
    vi.spyOn(runtime, 'listVisibleFolderWorkspaces').mockReturnValue(
      fake(store.getFolderWorkspaces())
    )
    vi.spyOn(runtime, 'resolveRuntimeFileTarget').mockImplementation(async (selector) => {
      if (selector === HOME || selector === `id:${HOME}`) {
        return fake({ executionHostId: 'local', worktree: { path: homePath } })
      }
      return fake({ executionHostId: 'local', worktree: { path: ownerDir } })
    })
    vi.spyOn(runtime, 'getWorktreePs').mockResolvedValue(
      fake({
        worktrees: [HOME, WORKER, OWNERS, OTHER_HOME, 'folder:owner-folder'].map((worktreeId) => ({
          worktreeId
        })),
        totalCount: 5,
        truncated: false
      })
    )
    vi.spyOn(runtime, 'listTerminals').mockResolvedValue(
      fake({
        terminals: [HOME, WORKER, OWNERS, FLOATING].map((worktreeId) => ({
          worktreeId,
          handle: `term-${worktreeId}`
        })),
        totalCount: 4,
        truncated: false
      })
    )
    vi.spyOn(runtime, 'showTerminal').mockImplementation(async (handle) => {
      if (handle === 'term-worker') {
        return fake({ handle, worktreeId: WORKER })
      }
      if (handle === 'term-home-owner') {
        return fake({ handle, worktreeId: HOME })
      }
      if (handle === 'term-floating') {
        return fake({ handle, worktreeId: FLOATING })
      }
      return fake({ handle, worktreeId: OWNERS })
    })
    vi.spyOn(runtime, 'readTerminal').mockResolvedValue(fake({ lines: ['ok'] }))
    vi.spyOn(runtime, 'browserTabShow').mockImplementation(async ({ page }) => {
      if (page === 'page-worker') {
        return fake({ tab: { browserPageId: page, worktreeId: WORKER } })
      }
      if (page === 'page-home-owner') {
        return fake({ tab: { browserPageId: page, worktreeId: HOME } })
      }
      return fake({ tab: { browserPageId: page, worktreeId: OWNERS } })
    })
    vi.spyOn(runtime, 'browserScreenshot').mockResolvedValue(fake({ ok: true }))
    const workspaceOf = new Map([
      [BOT_HOME_CHAT, HOME],
      [BOT_WORKER_CHAT, WORKER],
      [OWNERS_CHAT, OWNERS],
      [OTHER_BOT_CHAT, OTHER_HOME]
    ])
    setStructuredAgentSessionHost(
      fake<StructuredAgentSessionHost>({
        deps: {
          store: {
            listConversations: () => [],
            getConversation: (id: string) =>
              workspaceOf.has(id) ? { location: { workspaceId: workspaceOf.get(id) } } : null
          }
        }
      })
    )
    const dispatcher = new RpcDispatcher({ runtime, methods: ALL_RPC_METHODS })
    const call = async (scope: RpcCallerScope, method: string, params?: unknown) => {
      const response = await dispatcher.dispatch(
        { id: 'r1', authToken: '', method, params },
        { callerScope: scope, pairedDeviceId: 'viewer-dev', clientKind: 'runtime' }
      )
      return response.ok ? { result: response.result } : response.error
    }
    return { runtime, dispatcher, call, homeDir }
  }

  it('refuses cross-workspace files, git diffs, repos, chats, terminals, and host browser pages', async () => {
    const { runtime, call } = setupHost()
    const readFile = vi
      .spyOn(runtime, 'readMobileFile')
      .mockResolvedValue(fake({ content: 'secret' }))
    const readChatImage = vi.spyOn(runtime, 'readChatImagePreview').mockResolvedValue(fake({}))

    // Unrelated repo/worktree/folder files & traversal
    expect(
      await call(VIEWER, 'files.read', { worktree: `id:${OWNERS}`, relativePath: '.env' })
    ).toMatchObject({ code: 'not_found' })
    expect(
      await call(VIEWER, 'files.read', { worktree: `id:${HOME}`, relativePath: '../secret.txt' })
    ).toMatchObject({ code: 'not_found' })
    expect(
      await call(VIEWER, 'files.readChatImage', { worktree: `id:${HOME}`, path: '/etc/secret.png' })
    ).toMatchObject({ code: 'not_found' })
    expect(
      await call(VIEWER, 'files.readDocPreview', {
        worktree: `id:${WORKER}`,
        relativePath: '../escape.md',
        entryRelativePath: 'index.md',
        implicitRootRelativePath: null,
        authorizedRootRelativePaths: []
      })
    ).toMatchObject({ code: 'not_found' })
    expect(await call(VIEWER, 'files.listAll', { worktree: `id:${OWNERS}` })).toMatchObject({
      code: 'not_found'
    })
    expect(readFile).not.toHaveBeenCalled()
    expect(readChatImage).not.toHaveBeenCalled()

    // Unrelated git diffs, repos, and ports
    expect(
      await call(VIEWER, 'git.diff', {
        worktree: `id:${OWNERS}`,
        filePath: 'README.md',
        staged: false
      })
    ).toMatchObject({
      code: 'not_found'
    })
    expect(await call(VIEWER, 'repo.show', { repo: 'repo-owner' })).toMatchObject({
      code: 'not_found'
    })
    expect(await call(VIEWER, 'workspacePorts.scan', { repoId: 'repo-owner' })).toMatchObject({
      code: 'not_found'
    })

    // Unrelated chats & other bots
    expect(
      await call(VIEWER, 'agentSession.history', { sessionId: OWNERS_CHAT, direction: 'tail' })
    ).toMatchObject({ code: 'not_found' })
    expect(
      await call(VIEWER, 'agentSession.history', { sessionId: OTHER_BOT_CHAT, direction: 'tail' })
    ).toMatchObject({ code: 'not_found' })
    expect(await call(VIEWER, 'bots.chats', { botId: OTHER_BOT.id })).toMatchObject({
      code: 'not_found'
    })
    expect(
      await call(VIEWER, 'agentSession.find', { sessionId: OWNERS_CHAT, query: 'secret' })
    ).toMatchObject({
      code: 'not_found'
    })
    expect(
      await call(VIEWER, 'agentSession.accountUsage', { sessionId: OWNERS_CHAT })
    ).toMatchObject({
      code: 'not_found'
    })

    // Unrelated, floating, and owner-home terminals
    for (const handle of ['term-owner', 'term-floating', 'term-home-owner']) {
      expect(await call(VIEWER, 'terminal.read', { terminal: handle })).toMatchObject({
        code: 'not_found'
      })
    }
    expect(await call(VIEWER, 'terminal.resolveActive', {})).toMatchObject({ code: 'not_found' })

    // Unrelated host browser pages & owner-home browser pages
    for (const page of ['page-owner', 'page-home-owner']) {
      expect(await call(VIEWER, 'browser.screenshot', { page })).toMatchObject({
        code: 'not_found'
      })
    }
  })

  it('preserves read-only access to the shared bot folder, scoped chats, worker diffs/terminals/previews, and filtered lists', async () => {
    const { runtime, call } = setupHost()
    const readFile = vi
      .spyOn(runtime, 'readMobileFile')
      .mockResolvedValue(fake({ content: 'hello bot', isBinary: false }))
    const gitStatus = vi
      .spyOn(runtime, 'getRuntimeGitStatus')
      .mockResolvedValue(fake({ branch: 'main', files: [], conflictOperation: 'none' }))

    // Shared bot home folder read succeeds with allowProjectFolderLinks disabled
    expect(
      await call(VIEWER, 'files.read', { worktree: `id:${HOME}`, relativePath: 'bot-note.md' })
    ).toMatchObject({ result: { content: 'hello bot' } })
    expect(readFile).toHaveBeenCalledWith(`id:${HOME}`, 'bot-note.md', {
      allowProjectFolderLinks: false
    })

    // Shared bot chats (Home and worker workspace) pass admission
    expect(
      await call(VIEWER, 'agentSession.history', { sessionId: BOT_HOME_CHAT, direction: 'tail' })
    ).not.toMatchObject({ code: 'not_found' })
    expect(
      await call(VIEWER, 'agentSession.history', { sessionId: BOT_WORKER_CHAT, direction: 'tail' })
    ).not.toMatchObject({ code: 'not_found' })

    // Worker worktree git status, terminal read, and browser preview succeed
    expect(await call(VIEWER, 'git.status', { worktree: `id:${WORKER}` })).toHaveProperty('result')
    expect(gitStatus).toHaveBeenCalled()
    expect(await call(VIEWER, 'terminal.read', { terminal: 'term-worker' })).toMatchObject({
      result: { terminal: { lines: ['ok'] } }
    })
    expect(await call(VIEWER, 'browser.screenshot', { page: 'page-worker' })).toMatchObject({
      result: { ok: true }
    })

    // Filtered lists expose ONLY the shared bot's workspaces/repos/terminals
    const repos = z
      .object({ result: z.object({ repos: z.array(z.looseObject({ id: z.string() })) }) })
      .parse(await call(VIEWER, 'repo.list', {}))
    expect(repos.result.repos.map((r) => r.id)).toEqual(['repo-agent'])

    const ps = z
      .object({
        result: z.object({ worktrees: z.array(z.looseObject({ worktreeId: z.string() })) })
      })
      .parse(await call(VIEWER, 'worktree.ps', {}))
    expect(ps.result.worktrees.map((w) => w.worktreeId)).toEqual([HOME, WORKER])

    const terms = z
      .object({
        result: z.object({ terminals: z.array(z.looseObject({ worktreeId: z.string() })) })
      })
      .parse(await call(VIEWER, 'terminal.list', {}))
    expect(terms.result.terminals.map((t) => t.worktreeId)).toEqual([HOME, WORKER])

    // status.get uses scoped minimal view (no pairedDeviceId / host machine leakage)
    expect(await call(VIEWER, 'status.get', {})).not.toMatchObject({
      result: { pairedDeviceId: expect.anything() }
    })
  })
})
