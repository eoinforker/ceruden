import { randomUUID } from 'node:crypto'
import { app } from 'electron'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/agent-session-mutation-envelope'
import { createStructuredAgentSessionOperationId } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { agentSessionMessagePayload } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import type { PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { structuredAgentSessionConversationFence } from '../../native-chat/agent-session-wire/host/structured-agent-session-provider-child'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { PrWatchService } from './pr-watch-service'

const PR_WATCH_CALLER = { callerKey: 'trusted-local:pr-watch' }

async function wakeWorkspaceAgent(target: PrWatchTarget, summary: string): Promise<boolean> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return false
  }
  const tabs = host.listSessionTabs()
  const matching = tabs.find((tab) => tab.workspaceId === target.worktreeId)
  if (!matching) {
    return false
  }
  const fence = structuredAgentSessionConversationFence(host.deps.store, matching.sessionId)
  const body: AgentJournalMessageItem = {
    kind: 'message',
    role: 'user',
    blocks: [{ type: 'text', text: summary }]
  }
  const result = await host.send(PR_WATCH_CALLER, {
    envelope: {
      sessionId: matching.sessionId,
      clientOperationId: createStructuredAgentSessionOperationId(randomUUID, Date.now()),
      expectedRuntimeFence: fence,
      payloadFingerprint: computeAgentSessionPayloadFingerprint({
        method: 'agentSession.send',
        sessionId: matching.sessionId,
        fields: { body: agentSessionMessagePayload(body) }
      })
    },
    body
  })
  return result.ok
}

let singleton: PrWatchService | null = null
let quitHookRegistered = false

export function getPrWatchService(): PrWatchService {
  if (!singleton) {
    singleton = new PrWatchService({
      wakeWorkspaceAgent
    })
    if (!quitHookRegistered) {
      quitHookRegistered = true
      app.once('will-quit', () => {
        disposePrWatchService()
      })
    }
  }
  return singleton
}

export function disposePrWatchService(): void {
  singleton?.dispose()
  singleton = null
}
