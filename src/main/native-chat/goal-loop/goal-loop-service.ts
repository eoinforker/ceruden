import { randomUUID } from 'node:crypto'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/agent-session-mutation-envelope'
import { createStructuredAgentSessionOperationId } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { agentSessionMessagePayload } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { structuredAgentSessionConversationFence } from '../agent-session-wire/host/structured-agent-session-provider-child'
import type { StructuredAgentSessionHost } from '../agent-session-wire/host/structured-agent-session-host'
import {
  getStructuredAgentSessionHost,
  onStructuredAgentSessionHostChanged
} from '../agent-session-wire/host/structured-agent-session-registry'
import { GoalLoopCoordinator, type GoalLoopHostAdapter } from './goal-loop-coordinator'

const GOAL_LOOP_CALLER = { callerKey: 'trusted-local:goal-loop' }

function extractAssistantMessageText(body: AgentJournalMessageItem): string {
  const parts: string[] = []
  for (const block of body.blocks) {
    if (block.type === 'text' && block.text.trim() !== '') {
      parts.push(block.text)
    }
  }
  return parts.join('\n').trim()
}

function createHostAdapter(host: StructuredAgentSessionHost): GoalLoopHostAdapter {
  return {
    subscribeTurnCompletions: (subscriber) =>
      host.subscribeTurnCompletions({
        id: subscriber.id,
        emit: (event) => {
          if (event.type === 'completion') {
            subscriber.emit({
              type: 'completion',
              completion: {
                sessionId: event.completion.sessionId,
                turnId: event.completion.turnId,
                outcome: event.completion.outcome,
                awaitingUser: event.completion.awaitingUser
              }
            })
          } else if (event.type === 'end') {
            subscriber.emit({ type: 'end' })
          }
        },
        onClosed: subscriber.onClosed
      }),
    sendFollowUp: async (sessionId, text) => {
      const fence = structuredAgentSessionConversationFence(host.deps.store, sessionId)
      const body: AgentJournalMessageItem = {
        kind: 'message',
        role: 'user',
        blocks: [{ type: 'text', text }]
      }
      const result = await host.send(GOAL_LOOP_CALLER, {
        envelope: {
          sessionId,
          clientOperationId: createStructuredAgentSessionOperationId(randomUUID, Date.now()),
          expectedRuntimeFence: fence,
          payloadFingerprint: computeAgentSessionPayloadFingerprint({
            method: 'agentSession.send',
            sessionId,
            fields: { body: agentSessionMessagePayload(body) }
          })
        },
        body
      })
      return result.ok
    },
    readLastAssistantText: async (sessionId) => {
      try {
        const reads = await host.journalReads(sessionId)
        let latestText: string | null = null
        let latestSequence = -1
        await reads.visitItems({ kinds: ['message'] }, (_itemId, sequence, body, attribution) => {
          if (
            body.kind === 'message' &&
            body.role === 'assistant' &&
            attribution.agentId === undefined &&
            sequence >= latestSequence
          ) {
            const text = extractAssistantMessageText(body)
            if (text !== '') {
              latestSequence = sequence
              latestText = text
            }
          }
        })
        return latestText
      } catch {
        return null
      }
    }
  }
}

let singleton: GoalLoopCoordinator | null = null
let stopHostWatch: (() => void) | null = null

function syncHostAttachment(coordinator: GoalLoopCoordinator): void {
  const currentHost = getStructuredAgentSessionHost()
  coordinator.attachHost(currentHost ? createHostAdapter(currentHost) : null)
}

export function getGoalLoopCoordinator(): GoalLoopCoordinator {
  if (!singleton) {
    singleton = new GoalLoopCoordinator(null)
    syncHostAttachment(singleton)
    stopHostWatch = onStructuredAgentSessionHostChanged(() => {
      if (singleton) {
        syncHostAttachment(singleton)
      }
    })
  }
  return singleton
}

export function disposeGoalLoopCoordinator(): void {
  stopHostWatch?.()
  stopHostWatch = null
  singleton?.dispose()
  singleton = null
}
