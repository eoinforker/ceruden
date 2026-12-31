// What a chat or workspace left unfinished, from facts the host already has.
import type { AgentTurnOutcome } from '../agent-status/lifecycle/agent-turn-outcome'

const HOUR_MS = 60 * 60 * 1000
export const UNFINISHED_WORK_LIMITS = {
  /** A chat with a tab is still in front of the person until it has been quiet this long. */
  quietMs: HOUR_MS,
  maxAgeMs: 30 * 24 * HOUR_MS,
  /** Workspaces asked about with git in one reading. */
  gitWorkspaces: 12,
  dismissals: 500
} as const

export type UnfinishedReason =
  | { code: 'cut-off' | 'failed' | 'usage-limit' | 'question' }
  | { code: 'uncommitted' | 'unpushed' | 'unmerged'; count: number | null }

export type UnfinishedItem = {
  key: string
  /** Changes when something new happens, so a dismissal covers only what was seen. */
  fingerprint: string
  workspaceId: string
  workspaceName: string
  /** Absent when the row is about the workspace itself. */
  chat?: { sessionId: string; name: string }
  at: number
  reasons: UnfinishedReason[]
}

export type UnfinishedDismissals = Readonly<Record<string, string>>

export type UnfinishedChatFacts = {
  sessionId: string
  name: string
  workspaceId: string
  lastTurn?: { state: 'open' | 'settled'; outcome?: AgentTurnOutcome; at: number }
  createdAt: number
  /** It has a tab. */
  open: boolean
  /** An agent is on it, or will continue it on its own. */
  working: boolean
  /** A bot or another chat looks after it. */
  managed: boolean
  asked: boolean
  usageLimited: boolean
}

export type UnfinishedWorkspaceFacts = {
  workspaceId: string
  name: string
  archived: boolean
  at: number
  /** Null when not known, including a count git cut short. */
  uncommitted: number | null
  uncommittedUncounted?: boolean
  unpushed?: { code: 'unpushed' | 'unmerged'; count: number }
}

function chatReason(chat: UnfinishedChatFacts): UnfinishedReason | null {
  const turn = chat.lastTurn
  if (!turn) {
    return null
  }
  if (chat.asked) {
    // An open chat's question already shows as waiting on you.
    return chat.open ? null : { code: 'question' }
  }
  if (chat.usageLimited) {
    return { code: 'usage-limit' }
  }
  if (turn.state === 'open') {
    return { code: 'cut-off' }
  }
  switch (turn.outcome) {
    case 'interruption':
    case 'unconfirmed':
      return { code: 'cut-off' }
    case 'failure':
      return { code: 'failed' }
    // A Stop was the person's choice; anything else finished or is unknown.
    case 'success':
    case 'cancellation':
    case 'superseded':
    case undefined:
      return null
  }
}

function unlessDismissed(
  item: UnfinishedItem,
  dismissed: UnfinishedDismissals
): UnfinishedItem | null {
  return dismissed[item.key] === item.fingerprint ? null : item
}

export function unfinishedChat(
  chat: UnfinishedChatFacts,
  workspace: { name: string; archived: boolean },
  dismissed: UnfinishedDismissals,
  now: number
): UnfinishedItem | null {
  if (workspace.archived || chat.managed || chat.working || !chat.lastTurn) {
    return null
  }
  const age = now - chat.lastTurn.at
  if (
    age > UNFINISHED_WORK_LIMITS.maxAgeMs ||
    (chat.open && age < UNFINISHED_WORK_LIMITS.quietMs)
  ) {
    return null
  }
  const reason = chatReason(chat)
  return (
    reason &&
    unlessDismissed(
      {
        key: `chat:${chat.sessionId}`,
        fingerprint: `${reason.code}:${chat.lastTurn.at}`,
        workspaceId: chat.workspaceId,
        workspaceName: workspace.name,
        chat: { sessionId: chat.sessionId, name: chat.name },
        at: chat.lastTurn.at,
        reasons: [reason]
      },
      dismissed
    )
  )
}

/** Workspaces chats left behind, newest first: none of their chats is open, working or looked after. */
export function workspacesLeftBehind(
  chats: readonly UnfinishedChatFacts[],
  now: number
): { workspaceId: string; at: number }[] {
  const latest = new Map<string, number>()
  const busy = new Set<string>()
  for (const chat of chats) {
    if (chat.open || chat.working || chat.managed) {
      busy.add(chat.workspaceId)
    }
    const at = chat.lastTurn?.at ?? chat.createdAt
    latest.set(chat.workspaceId, Math.max(at, latest.get(chat.workspaceId) ?? 0))
  }
  return [...latest]
    .filter(([id, at]) => !busy.has(id) && now - at <= UNFINISHED_WORK_LIMITS.maxAgeMs)
    .map(([workspaceId, at]) => ({ workspaceId, at }))
    .sort((left, right) => right.at - left.at)
}

export function unfinishedWorkspace(
  facts: UnfinishedWorkspaceFacts,
  dismissed: UnfinishedDismissals
): UnfinishedItem | null {
  if (facts.archived) {
    return null
  }
  const reasons: UnfinishedReason[] = []
  if (facts.uncommittedUncounted || (facts.uncommitted ?? 0) > 0) {
    reasons.push({ code: 'uncommitted', count: facts.uncommitted })
  }
  if (facts.unpushed && facts.unpushed.count > 0) {
    reasons.push(facts.unpushed)
  }
  if (reasons.length === 0) {
    return null
  }
  return unlessDismissed(
    {
      key: `workspace:${facts.workspaceId}`,
      fingerprint: [facts.at, facts.uncommitted, facts.unpushed?.count ?? 0].join(':'),
      workspaceId: facts.workspaceId,
      workspaceName: facts.name,
      at: facts.at,
      reasons
    },
    dismissed
  )
}
