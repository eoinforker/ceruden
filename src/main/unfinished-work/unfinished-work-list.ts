// Unfinished work on this host, read only when asked for.
import {
  unfinishedChat,
  unfinishedWorkspace,
  UNFINISHED_WORK_LIMITS,
  workspacesLeftBehind,
  type UnfinishedItem
} from '../../shared/unfinished-work/unfinished-work'
import type { UnfinishedWorkFound } from '../../shared/unfinished-work/unfinished-work-results'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'
import { getStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { CerudenRuntimeService } from '../runtime/ceruden-runtime'
import { unfinishedChatFacts } from './unfinished-work-chats'
import { readUnfinishedDismissals } from './unfinished-work-dismissals'
import { unfinishedGitFacts } from './unfinished-work-git'

async function stoppedAtUsageLimit(
  host: StructuredAgentSessionHost,
  sessionId: string
): Promise<boolean> {
  try {
    return (await (await host.journalReads(sessionId)).usageLimitCut()) !== null
  } catch {
    return false
  }
}

export async function listUnfinishedWork(
  runtime: CerudenRuntimeService
): Promise<UnfinishedWorkFound> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return { items: [], moreWorkspaces: false }
  }
  const now = Date.now()
  const dismissed = await readUnfinishedDismissals()
  const chats = host.deps.store.listRecords().map((record) => unfinishedChatFacts(host, record))
  // A workspace that cannot be found was deleted, and so was its work.
  const findWorkspace = (id: string) =>
    runtime.showManagedWorktree(`id:${id}`, undefined, { matchFolders: true }).catch(() => null)
  const rows = new Map<string, ReturnType<typeof findWorkspace>>()
  const workspaceOf = (id: string): ReturnType<typeof findWorkspace> => {
    const found = rows.get(id) ?? findWorkspace(id)
    rows.set(id, found)
    return found
  }
  const items: UnfinishedItem[] = []
  for (const chat of chats) {
    // Ask the rule before looking the workspace up, so finished chats cost nothing.
    if (!unfinishedChat(chat, { name: '', archived: false }, dismissed, now)) {
      continue
    }
    const row = await workspaceOf(chat.workspaceId)
    const item =
      row &&
      unfinishedChat(
        // Only a failed reply is worth reading the chat for: nothing published says why it failed.
        chat.lastTurn?.outcome === 'failure' && !chat.usageLimited
          ? { ...chat, usageLimited: await stoppedAtUsageLimit(host, chat.sessionId) }
          : chat,
        { name: row.displayName, archived: row.isArchived === true },
        dismissed,
        now
      )
    if (item) {
      items.push(item)
    }
  }
  let asked = 0
  let moreWorkspaces = false
  // One at a time: a reading must never crowd out the person's own git.
  for (const { workspaceId, at } of workspacesLeftBehind(chats, now)) {
    if (host.deps.isBotHome?.(workspaceId)) {
      continue
    }
    const row = await workspaceOf(workspaceId)
    if (!row || row.isArchived) {
      continue
    }
    if (asked >= UNFINISHED_WORK_LIMITS.gitWorkspaces) {
      moreWorkspaces = true
      break
    }
    const git = await unfinishedGitFacts(runtime, row)
    if (!git) {
      continue
    }
    asked += 1
    const item = unfinishedWorkspace(
      { workspaceId, name: row.displayName, archived: false, at, ...git },
      dismissed
    )
    if (item) {
      items.push(item)
    }
  }
  return { items: items.sort((left, right) => right.at - left.at), moreWorkspaces }
}
