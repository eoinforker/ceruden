import { randomUUID } from 'node:crypto'
import { app } from 'electron'
import type { AgentJournalMessageItem } from '../../../shared/agent-session/journal/agent-session-journal-types'
import { computeAgentSessionPayloadFingerprint } from '../../../shared/agent-session/lifecycle/operations/agent-session-mutation-envelope'
import { createStructuredAgentSessionOperationId } from '../../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { agentSessionMessagePayload } from '../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import {
  AGENT_PROMPT_BRACKETED_PASTE_END,
  AGENT_PROMPT_BRACKETED_PASTE_START,
  AGENT_PROMPT_POST_PASTE_SUBMIT_DELAY_MS,
  AGENT_PROMPT_SUBMIT,
  agentPromptSubmitJoinsPasteFrame
} from '../../../shared/agent-launch/startup/agent-prompt-injection'
import { sanitizeAgentPromptText } from '../../../shared/agent-launch/startup/agent-prompt-sanitize'
import type { TerminalAgent } from '../../../shared/agent-status/identity/terminal-agent'
import type { PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { physicalWorkspaceOf } from '../../../shared/workspace/identity/person-workspace-key'
import { worktreeIdsEqual } from '../../../shared/worktree/id'
import { agentHookServer } from '../../agent-hooks/server/agent-hook-server'
import { getPtyIdForPaneKey } from '../../ipc/pty/pane/key-state'
import { tryGetProviderForPty } from '../../ipc/pty/provider/registry'
import { structuredAgentSessionConversationFence } from '../../native-chat/agent-session-wire/host/structured-agent-session-provider-child'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { IPtyProvider } from '../../providers/pty/provider-contract'
import { PrWatchService } from './pr-watch-service'

const PR_WATCH_CALLER = { callerKey: 'trusted-local:pr-watch' }

function sameWorkspace(left: string | undefined, right: string): boolean {
  if (!left) {
    return false
  }
  return left === right || worktreeIdsEqual(physicalWorkspaceOf(left), physicalWorkspaceOf(right))
}

function terminalAgentPriority(state: string): number {
  if (state === 'done' || state === 'waiting') {
    return 0
  }
  if (state === 'working') {
    return 1
  }
  return 2
}

async function writeToPty(provider: IPtyProvider, ptyId: string, data: string): Promise<boolean> {
  if (provider.writeWithSettlement) {
    const settled = await provider.writeWithSettlement(ptyId, data)
    return settled.outcome === 'accepted'
  }
  return provider.write(ptyId, data) !== false
}

/** Delivers a PR watch summary into an active terminal agent PTY via Ceruden's bracketed-paste contract. */
export async function deliverPrWatchPromptToTerminalAgent(
  target: PrWatchTarget,
  summary: string
): Promise<boolean> {
  const sanitized = sanitizeAgentPromptText(summary).trim()
  if (sanitized === '') {
    return false
  }
  const candidates = agentHookServer
    .getStatusSnapshot({ excludeEndedProviderSessions: true })
    .filter(
      (row) =>
        !row.structuredHost && row.paneKey && sameWorkspace(row.worktreeId, target.worktreeId)
    )
    .sort((left, right) => {
      const priorityDiff = terminalAgentPriority(left.state) - terminalAgentPriority(right.state)
      if (priorityDiff !== 0) {
        return priorityDiff
      }
      return (right.receivedAt ?? 0) - (left.receivedAt ?? 0)
    })

  for (const candidate of candidates) {
    const ptyId = getPtyIdForPaneKey(candidate.paneKey)
    if (!ptyId) {
      continue
    }
    const provider = tryGetProviderForPty(ptyId)
    if (!provider) {
      continue
    }
    const paste = `${AGENT_PROMPT_BRACKETED_PASTE_START}${sanitized}${AGENT_PROMPT_BRACKETED_PASTE_END}`
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: agentHookServer records terminal agentType strings matching TerminalAgent | undefined.
    const agent = candidate.agentType as TerminalAgent | undefined
    try {
      if (agentPromptSubmitJoinsPasteFrame(agent)) {
        if (await writeToPty(provider, ptyId, `${paste}${AGENT_PROMPT_SUBMIT}`)) {
          return true
        }
        continue
      }
      if (!(await writeToPty(provider, ptyId, paste))) {
        continue
      }
      await new Promise((resolve) => setTimeout(resolve, AGENT_PROMPT_POST_PASTE_SUBMIT_DELAY_MS))
      if (await writeToPty(provider, ptyId, AGENT_PROMPT_SUBMIT)) {
        return true
      }
    } catch {
      // Try the next active terminal agent pane if this PTY exited mid-delivery.
    }
  }
  return false
}

async function wakeStructuredSessionAgent(
  target: PrWatchTarget,
  summary: string
): Promise<boolean> {
  const host = getStructuredAgentSessionHost()
  if (!host) {
    return false
  }
  const tabs = host.listSessionTabs()
  const matching = tabs.find((tab) => sameWorkspace(tab.workspaceId, target.worktreeId))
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

async function wakeWorkspaceAgent(target: PrWatchTarget, summary: string): Promise<boolean> {
  if (await wakeStructuredSessionAgent(target, summary)) {
    return true
  }
  return deliverPrWatchPromptToTerminalAgent(target, summary)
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
