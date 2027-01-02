// A workspace teammate's call, once its method is admitted by teammate-method-classes.json. A trusted
// teammate has the owner's access: a call runs as the owner's would, whatever it names, and only what
// a `filtered` list answers is kept to the agent's workspaces (design §3.6: scoped is what the host
// lists, not what it refuses). The shared agent itself, its views and the caller's own connection
// keep the share guard every teammate has, so the tier only ever adds to what a teammate may do.
import {
  isStreamingMethod,
  type RpcContext,
  type RpcMethod,
  type RpcStreamingMethod
} from '../../runtime/rpc/core'
import type { BotShareCallerScope } from '../../runtime/rpc/callers/rpc-caller-scope'
import {
  TEAMMATE_ACCOUNT_WIDE,
  TEAMMATE_SHARED_AGENT_ONLY,
  teammateMethodClass,
  writesHostTabList,
  writesNamedTabList
} from './teammate-rules'
import { isTeammateViewerMethodAllowed } from './teammate-viewer-rules'
import { botLinearWorkspaces, botSlackApps } from '../../../shared/bot-types'
import { botOfSession } from '../bot-session-tabs'
import { webhookAgentOf } from '../../runtime/rpc/methods/bots-composio-ingress'
import {
  admitBotShareCall,
  type BotShareRefusal
} from '../../runtime/rpc/dispatch/bot-share-call-admission'
import { getAgentSessionAttachmentStore } from '../../native-chat/agent-session-attachments/agent-session-attachment-store-registry'
import type { AgentWorkspaceSet } from '../../runtime/workspaces/process-listing/agent-workspace-set'
import { readTeammateWorkspaceSet } from './agent-workspace-tracker'
import {
  refuseViewerFilteredListParams,
  refuseViewerScopedTarget,
  viewerReachesSession
} from './teammate-workspace-view'
import { withTeammateLists } from './teammate-workspace-lists'
import { withWireWorkspaces } from './teammate-wire-workspaces'
import { withTeammateForwards } from './teammate-emulator-forwards'

import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'

type Admitted = { method: RpcMethod | RpcStreamingMethod; params: unknown }

const NamedWorkspace = lazyZodSchema(() =>
  z.looseObject({
    worktree: z.string().optional().catch(undefined),
    target: z
      .looseObject({ worktree: z.string().optional().catch(undefined) })
      .optional()
      .catch(undefined)
  })
)

const VIEWER_FILTERED_STREAM_METHODS = new Set([
  'layout.subscribe',
  'runtime.clientEvents.subscribe'
])
const VIEWER_CATALOG_METHODS = new Set([
  'agentSession.agents',
  'agentSession.subscribeAvailability',
  'agentSession.modelCatalog',
  'preflight.agentModels',
  'preflight.installedAgents'
])

function withViewerFilteredStreamScope<M extends RpcMethod | RpcStreamingMethod>(
  method: M,
  scope: BotShareCallerScope
): M {
  if (!isStreamingMethod(method)) {
    return method
  }
  const filteredScope: BotShareCallerScope = { ...scope, workspaceTier: true }
  const handler: RpcStreamingMethod['handler'] = (params, ctx, emit) =>
    method.handler(params, { ...ctx, callerScope: filteredScope }, emit)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: streaming handler wrapper preserves method contract.
  return { ...method, handler } as M
}

async function admitViewerCall<A extends Admitted>(
  context: RpcContext,
  scope: BotShareCallerScope,
  admitted: A
): Promise<A | { refusal: BotShareRefusal }> {
  const { method, params } = admitted
  const name = method.name
  if (!isTeammateViewerMethodAllowed(name) || writesNamedTabList(name)) {
    return { refusal: 'method_not_found' }
  }
  let cachedSet: Promise<AgentWorkspaceSet> | undefined
  const getSet = (): Promise<AgentWorkspaceSet> =>
    (cachedSet ??= readTeammateWorkspaceSet(context.runtime, scope))
  const allow = () => ({ ...admitted, method: withWireWorkspaces(method) })

  if (method.share !== 'not-shared') {
    if (method.share.kind === 'chat') {
      return (await viewerReachesSession(context, scope, method.share.sessionId(params), getSet))
        ? allow()
        : { refusal: 'session_not_found' }
    }
    if (method.share.kind === 'attachment') {
      const path = method.share.path(params)
      await context.runtime.ensureStructuredAgentSessionHost?.().catch(() => undefined)
      const claimed = path
        ? ((await getAgentSessionAttachmentStore()?.claimingSessions(path)) ?? [])
        : []
      for (const sessionId of claimed) {
        if (await viewerReachesSession(context, scope, sessionId, getSet)) {
          return allow()
        }
      }
      return { refusal: 'session_not_found' }
    }
    const answer = await admitBotShareCall(context.runtime, scope, method.share, params)
    return 'refusal' in answer
      ? answer
      : { ...admitted, method: withWireWorkspaces(method), params: answer.params }
  }

  if (VIEWER_FILTERED_STREAM_METHODS.has(name)) {
    return { ...admitted, method: withWireWorkspaces(withViewerFilteredStreamScope(method, scope)) }
  }
  const kind = teammateMethodClass(name)
  if (kind === 'filtered') {
    const listRefusal = await refuseViewerFilteredListParams(params, getSet)
    return listRefusal
      ? { refusal: listRefusal }
      : { ...admitted, method: withWireWorkspaces(withTeammateLists(method)) }
  }
  if (kind === 'own' || VIEWER_CATALOG_METHODS.has(name)) {
    return allow()
  }
  const targetRefusal = await refuseViewerScopedTarget(context, scope, name, params, getSet)
  return targetRefusal ? { refusal: targetRefusal } : allow()
}

/** The workspace a call names: `worktree`, or a launch `target`'s. A target that makes a new
 *  workspace names it too (`new`); `none` leaves the host's window to pick one. */
function namedWorktree(params: unknown): { worktree: string } | 'new' | 'none' {
  const named = NamedWorkspace.safeParse(params).data
  const worktree = named?.worktree ?? named?.target?.worktree
  return worktree !== undefined ? { worktree } : named?.target ? 'new' : 'none'
}

const NamedAgent = lazyZodSchema(() =>
  z.looseObject({
    botId: z.string().nullable().optional().catch(undefined),
    hookId: z.string().optional().catch(undefined),
    botToken: z.unknown().optional(),
    callerSessionId: z.string().optional().catch(undefined),
    workspaceId: z.string().optional().catch(undefined),
    teamId: z.string().optional().catch(undefined)
  })
)

/** Rule 1: an agent call names nothing but the shared agent; an agent's token is the agent's own,
 *  never a teammate's to send. */
function namesAnotherAgent(
  context: RpcContext,
  scope: BotShareCallerScope,
  methodName: string,
  params: unknown
): boolean {
  if (!TEAMMATE_SHARED_AGENT_ONLY.has(methodName)) {
    return false
  }
  const named = NamedAgent.safeParse(params).data ?? {}
  if (named.botToken !== undefined || (named.botId !== undefined && named.botId !== scope.botId)) {
    return true
  }
  if (
    named.callerSessionId !== undefined &&
    botOfSession(context.runtime.bots, named.callerSessionId)?.id !== scope.botId
  ) {
    return true
  }
  if (methodName === 'bots.linear.members') {
    const bot = context.runtime.bots.list().find((entry) => entry.id === scope.botId)
    if (
      !bot ||
      !named.workspaceId ||
      !botLinearWorkspaces(bot).some((ws) => ws.workspaceId === named.workspaceId)
    ) {
      return true
    }
  }
  // No team names the agent's first Slack workspace, as the cloud reads it.
  if (methodName === 'bots.slack.members' && named.teamId !== undefined) {
    const bot = context.runtime.bots.list().find((entry) => entry.id === scope.botId)
    if (!bot || !botSlackApps(bot).some((app) => app.teamId === named.teamId)) {
      return true
    }
  }
  return named.hookId !== undefined && webhookAgentOf(context.runtime, named.hookId) !== scope.botId
}

/** Rule 4: in their own Home a teammate's tab writes land in their own workspace; the host's list
 *  methods still refuse it there. Rule 3: a teammate never opens a tab in whatever workspace the host's
 *  window shows, so a tab-list write naming none is refused. */
async function writesHostTabsInOwnHome(
  context: RpcContext,
  scope: BotShareCallerScope,
  methodName: string,
  params: unknown
): Promise<boolean> {
  if (!writesNamedTabList(methodName)) {
    return false
  }
  const named = namedWorktree(params)
  return (
    named === 'none' ||
    // A view of the owner's own workspace writes the host's list there, as a worker workspace's.
    (writesHostTabList(methodName) &&
      named !== 'new' &&
      !scope.viewsOwnerList &&
      (await context.runtime.namesTeammateHome(named.worktree, scope)))
  )
}

/** Rule 1, for every teammate, before their tier's own rules: an account-wide agent method is refused,
 *  and a shared-agent-only one that names another agent. */
export function teammateAgentRefusal(
  context: RpcContext,
  scope: BotShareCallerScope,
  methodName: string,
  params: unknown
): BotShareRefusal | null {
  return TEAMMATE_ACCOUNT_WIDE.has(methodName) ||
    namesAnotherAgent(context, scope, methodName, params)
    ? 'method_not_found'
    : null
}

export async function admitTeammateCall<A extends Admitted>(
  context: RpcContext,
  scope: BotShareCallerScope,
  admitted: A
): Promise<A | { refusal: BotShareRefusal }> {
  if (scope.role === 'viewer') {
    return admitViewerCall(context, scope, admitted)
  }
  const { method, params } = admitted
  // The shared agent itself, its views, and the caller's own connection: as for any teammate.
  if (method.share !== 'not-shared' && ['bot', 'scoped', 'self'].includes(method.share.kind)) {
    const answer = await admitBotShareCall(context.runtime, scope, method.share, params)
    return 'refusal' in answer
      ? answer
      : { ...admitted, method: withWireWorkspaces(method), params: answer.params }
  }
  const kind = teammateMethodClass(method.name)
  if (kind === 'refused' || (await writesHostTabsInOwnHome(context, scope, method.name, params))) {
    return { refusal: 'method_not_found' }
  }
  const listed = kind === 'filtered' ? withTeammateLists(method) : withTeammateForwards(method)
  return { ...admitted, method: withWireWorkspaces(listed) }
}
