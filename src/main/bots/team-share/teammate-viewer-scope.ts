import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import {
  agentHasWorkspace,
  type AgentWorkspaceSet
} from '../../runtime/workspaces/process-listing/agent-workspace-set'
import type { BotShareCallerScope } from '../../runtime/rpc/callers/rpc-caller-scope'
import type { RpcContext } from '../../runtime/rpc/core'
import type { BotShareRefusal } from '../../runtime/rpc/dispatch/bot-share-call-admission'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { getRuntimeBrowserPageRegistry } from '../../runtime/browser/client-pages/runtime-browser-page-registry'
import { toWireWorkspaceId } from '../../runtime/session-tabs/person/person-workspace-target'
import { botShareReachesSession } from './bot-share-chats'
import { teammateTabListKey } from './teammate-rules'

const ViewerScopeParams = lazyZodSchema(() =>
  z.looseObject({
    worktree: z.string().optional().catch(undefined),
    worktreeId: z.string().optional().catch(undefined),
    repoId: z.string().optional().catch(undefined),
    repo: z.string().optional().catch(undefined),
    terminal: z.string().optional().catch(undefined),
    page: z.string().optional().catch(undefined),
    sessionId: z.string().optional().catch(undefined),
    party: z.unknown().optional(),
    address: z.unknown().optional(),
    transcriptPath: z.unknown().optional(),
    relativePath: z.string().optional().catch(undefined),
    entryRelativePath: z.string().optional().catch(undefined),
    implicitRootRelativePath: z.string().nullable().optional().catch(undefined),
    authorizedRootRelativePaths: z.array(z.string()).optional().catch(undefined)
  })
)

const VIEWER_EXTRA_WORKTREE_METHODS = new Set([
  'worktree.show',
  'session.tabs.list',
  'session.tabs.subscribe',
  'session.tabs.unsubscribe',
  'markdown.readTab',
  'session.readTerminalScrollback',
  'files.listAll',
  'files.listMarkdownDocuments',
  'files.pathsExist',
  'files.search',
  'files.readDocPreview',
  'files.readDocPreviewChunk'
])

const stripIdPrefix = (selector: string): string =>
  selector.startsWith('id:') ? selector.slice(3) : selector

const isSafeRelativeDocPath = (value: string): boolean =>
  !value.startsWith('/') &&
  !value.startsWith('\\') &&
  !/^[A-Za-z]:/.test(value) &&
  !value.split(/[\\/]/).includes('..')

function sessionIdFromParty(party: unknown): string | undefined {
  if (typeof party === 'string') {
    return party.startsWith('session:') ? party.slice('session:'.length) : undefined
  }
  if (typeof party !== 'object' || party === null) {
    return undefined
  }
  const sessionId = Reflect.get(party, 'sessionId')
  if (typeof sessionId === 'string' && sessionId.length > 0) {
    return sessionId
  }
  const id = Reflect.get(party, 'id')
  return typeof id === 'string' && id.startsWith('session:')
    ? id.slice('session:'.length)
    : undefined
}

/** Whether a read-only viewer reaches `sessionId` (shared bot's Home or one of its worker workspaces). */
export async function viewerReachesSession(
  context: RpcContext,
  scope: BotShareCallerScope,
  sessionId: string | undefined,
  getSet: () => Promise<AgentWorkspaceSet>
): Promise<boolean> {
  if (!sessionId) {
    return false
  }
  await context.runtime.ensureStructuredAgentSessionHost?.().catch(() => undefined)
  if (botShareReachesSession(context.runtime, scope, sessionId)) {
    return true
  }
  const workspaceId =
    getStructuredAgentSessionHost()?.deps?.store?.getConversation(sessionId)?.location?.workspaceId
  return workspaceId ? agentHasWorkspace(await getSet(), workspaceId) : false
}

/** Fail-closed target verification for a viewer's `not-shared` read-only call; returns refusal or null. */
export async function refuseViewerScopedTarget(
  context: RpcContext,
  scope: BotShareCallerScope,
  name: string,
  params: unknown,
  getSet: () => Promise<AgentWorkspaceSet>
): Promise<BotShareRefusal | null> {
  const parsed = ViewerScopeParams.safeParse(params).data ?? {}
  if (
    name.startsWith('git.') ||
    name.startsWith('hostedReview.') ||
    VIEWER_EXTRA_WORKTREE_METHODS.has(name)
  ) {
    if (!parsed.worktree || !agentHasWorkspace(await getSet(), stripIdPrefix(parsed.worktree))) {
      return 'method_not_found'
    }
    if (name === 'files.readDocPreview' || name === 'files.readDocPreviewChunk') {
      const docPaths = [
        parsed.relativePath,
        parsed.entryRelativePath,
        parsed.implicitRootRelativePath ?? undefined,
        ...(parsed.authorizedRootRelativePaths ?? [])
      ].filter((value): value is string => value !== undefined)
      return docPaths.every(isSafeRelativeDocPath) ? null : 'path_not_found'
    }
    return null
  }
  if (name.startsWith('repo.') || name === 'workspacePorts.scan') {
    const repoId = parsed.repoId ?? parsed.repo
    return repoId && (await getSet()).repoIds.has(stripIdPrefix(repoId)) ? null : 'method_not_found'
  }
  if (
    (name.startsWith('github.') && !name.startsWith('github.project.')) ||
    (name.startsWith('gitlab.') && name !== 'gitlab.todos')
  ) {
    const set = await getSet()
    const repoId = parsed.repoId ?? parsed.repo
    const ok =
      (parsed.worktree !== undefined && agentHasWorkspace(set, stripIdPrefix(parsed.worktree))) ||
      (repoId !== undefined && set.repoIds.has(stripIdPrefix(repoId)))
    return ok ? null : 'method_not_found'
  }
  if (
    name === 'terminal.resolvePane' ||
    name === 'terminal.agentId' ||
    name === 'terminal.resolveActive'
  ) {
    const set = await getSet()
    const raw = name === 'terminal.resolveActive' ? parsed.worktree : parsed.worktreeId
    const target = raw ? stripIdPrefix(raw) : undefined
    return target && target !== set.homeKey && agentHasWorkspace(set, target)
      ? null
      : 'method_not_found'
  }
  if (name.startsWith('terminal.') && name !== 'terminal.readKittyFile') {
    if (!parsed.terminal) {
      return 'method_not_found'
    }
    const [shown, set] = await Promise.all([
      context.runtime.showTerminal?.(parsed.terminal).catch(() => null),
      getSet()
    ])
    if (!shown?.worktreeId || !agentHasWorkspace(set, shown.worktreeId)) {
      return 'method_not_found'
    }
    return shown.worktreeId === set.homeKey &&
      context.runtime.terminalHolderOfHandle?.(parsed.terminal) !== teammateTabListKey(scope)
      ? 'method_not_found'
      : null
  }
  if (name.startsWith('browser.')) {
    const set = await getSet()
    const explicitWorktree = parsed.worktree ? stripIdPrefix(parsed.worktree) : undefined
    if (explicitWorktree !== undefined && !agentHasWorkspace(set, explicitWorktree)) {
      return 'method_not_found'
    }
    if (!parsed.page) {
      const worktreeOnly = name === 'browser.tabProfileShow' || name === 'browser.siteDisplay'
      return worktreeOnly && explicitWorktree && explicitWorktree !== set.homeKey
        ? null
        : 'method_not_found'
    }
    const pageRegistry = getRuntimeBrowserPageRegistry(context.runtime)
    const directPage = pageRegistry.getPage(parsed.page)
    const resolvedPage =
      directPage?.browserPageId ??
      (await context.runtime.resolveBrowserPageReference?.(parsed.page, parsed.worktree)) ??
      parsed.page
    const clientPage = directPage ?? pageRegistry.getPage(resolvedPage)
    let pageWorktreeId: string | undefined = clientPage
      ? toWireWorkspaceId(clientPage.workspaceId)
      : undefined
    if (!pageWorktreeId && typeof context.runtime.browserTabShow === 'function') {
      const shown = await context.runtime
        .browserTabShow({
          page: resolvedPage,
          ...(parsed.worktree ? { worktree: parsed.worktree } : {})
        })
        .catch(() => null)
      pageWorktreeId = shown?.tab?.worktreeId ?? undefined
    }
    return pageWorktreeId &&
      pageWorktreeId !== set.homeKey &&
      agentHasWorkspace(set, pageWorktreeId)
      ? null
      : 'method_not_found'
  }
  if (name === 'nativeChat.readSession' || name === 'nativeChat.subscribe') {
    return parsed.transcriptPath === undefined &&
      (await viewerReachesSession(context, scope, parsed.sessionId, getSet))
      ? null
      : parsed.transcriptPath !== undefined
        ? 'method_not_found'
        : 'session_not_found'
  }
  if (name.startsWith('orchestration.')) {
    const sessionId =
      parsed.sessionId ?? sessionIdFromParty(parsed.party) ?? sessionIdFromParty(parsed.address)
    return (await viewerReachesSession(context, scope, sessionId, getSet))
      ? null
      : 'session_not_found'
  }
  return 'method_not_found'
}

/** Rejects optional `worktree`/`repoId` filter params on `filtered` viewer lists when outside the bot's set. */
export async function refuseViewerFilteredListParams(
  params: unknown,
  getSet: () => Promise<AgentWorkspaceSet>
): Promise<BotShareRefusal | null> {
  const parsed = ViewerScopeParams.safeParse(params).data ?? {}
  if (parsed.worktree === undefined && parsed.repoId === undefined) {
    return null
  }
  const set = await getSet()
  const badWorktree =
    parsed.worktree !== undefined && !agentHasWorkspace(set, stripIdPrefix(parsed.worktree))
  const badRepo = parsed.repoId !== undefined && !set.repoIds.has(stripIdPrefix(parsed.repoId))
  return badWorktree || badRepo ? 'method_not_found' : null
}
