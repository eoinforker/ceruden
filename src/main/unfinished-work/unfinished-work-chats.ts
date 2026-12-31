// Each saved chat's facts, from its record and the status the host last published.
import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import { isBotGroupMemberSession } from '../../shared/bots/bot-group'
import type { UnfinishedChatFacts } from '../../shared/unfinished-work/unfinished-work'
import type { StructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-host'

const NAME_CHARS = 80

export function unfinishedChatFacts(
  host: StructuredAgentSessionHost,
  record: AgentSessionRecord
): UnfinishedChatFacts {
  const { store, isBotHome } = host.deps
  const { sessionId, lastTurn } = record
  const summary = host.readStatusSummary(sessionId)
  const limit = summary?.usageLimitContinue
  // With nothing published, an unreleased lease may still have an agent on an open turn.
  const unproven = !summary && lastTurn?.state === 'open' && record.lease.claimStatus !== 'released'
  const name = record.conversationName || lastTurn?.prompt?.split('\n')[0] || ''
  return {
    sessionId,
    name: name.slice(0, NAME_CHARS),
    workspaceId: record.location.workspaceId,
    ...(lastTurn ? { lastTurn } : {}),
    createdAt: record.createdAt,
    open: store.isSessionTabVisible(sessionId),
    working: summary?.status === 'working' || limit?.state === 'scheduled' || unproven,
    managed:
      store.isSessionInBackground(sessionId) ||
      isBotGroupMemberSession(sessionId) ||
      isBotHome?.(record.location.workspaceId) === true,
    asked:
      summary?.status === 'attention' || summary?.awaitsAnswer === true || lastTurn?.asked === true,
    usageLimited: limit !== undefined
  }
}
