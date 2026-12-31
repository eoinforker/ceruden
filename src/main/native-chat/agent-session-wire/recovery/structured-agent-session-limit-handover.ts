// Carry a chat on with the agent its person chose, when its own agent reaches a usage limit.

import { createHash } from 'node:crypto'
import {
  AGENT_SESSION_LIMIT_HANDOVER_MESSAGE,
  limitHandoverNote
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-limit-handover'
import { RESTART_CONTINUATION_ROW_PREFIX } from '../../../../shared/agent-session/lifecycle/stopping/agent-session-stop-row-identity'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import type { NativeChatUsageLimitCut } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'
import { tuiAgentDisplayName } from '../../../../shared/agent-launch/catalog/tui-agent-display-names'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import type { StructuredAgentSessionRequestFailure } from '../observations/structured-agent-session-request-failures'
import { providerDisplayName } from '../operations/structured-agent-session-provider-handoff'
import { writeStructuredAgentSessionCerudenNote } from '../structured-agent-session-ceruden-note'
import { connectorClaimFor } from './structured-agent-session-connector-claims'
import { STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER } from './structured-agent-session-restart-resume-wiring'
import { isUsageLimitChatOpen } from './structured-agent-session-usage-limit-disposition'

/** A limit this close to its reset is waited out: changing agent costs more than the wait. */
export const LIMIT_HANDOVER_SHORTEST_WAIT_MS = 10 * 60_000
const LIMIT_HANDOVER_DELAY_MS = 1_500

type LimitHandoverHost = Pick<
  StructuredAgentSessionHost,
  'deps' | 'conversation' | 'journalReads' | 'send' | 'usageLimitContinue'
>

export type LimitHandoverDeps = {
  host: () => LimitHandoverHost | null
  /** The agent the person chose to carry this chat on; null leaves the chat waiting. */
  targetFor: (record: AgentSessionRecord) => string | null
  /** Whether that agent's program is on this computer: a chat handed to a missing one is stuck. */
  agentInstalled: (agent: string) => Promise<boolean>
  /** Someone else already answers for this chat's work, such as the agent that dispatched it. */
  heldElsewhere: (record: AgentSessionRecord) => boolean
  logger: StructuredAgentSessionLogger
  now?: () => number
  delayMs?: number
}

const agentName = (agent: string): string =>
  tuiAgentDisplayName(agent) ?? providerDisplayName(agent)

export class StructuredAgentSessionLimitHandover {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  /** When each agent's whole-account limit ends, so a chat is never handed to a stopped agent. */
  private readonly limitedUntil = new Map<string, number>()

  constructor(private readonly deps: LimitHandoverDeps) {}

  onRequestFailure = (failure: StructuredAgentSessionRequestFailure): void => {
    if (failure.kind !== 'turn' || failure.outcome !== 'failure') {
      return
    }
    const { sessionId, id } = failure
    clearTimeout(this.timers.get(sessionId))
    // The delay lets a stop or a message sent as the limit landed win.
    const timer = setTimeout(() => {
      this.timers.delete(sessionId)
      void this.handOver(sessionId, id).catch((error: unknown) =>
        this.deps.logger.warn('carrying a limited chat on with another agent failed', {
          scope: 'limit-handover',
          sessionId,
          error
        })
      )
    }, this.deps.delayMs ?? LIMIT_HANDOVER_DELAY_MS)
    timer.unref?.()
    this.timers.set(sessionId, timer)
  }

  stop(): void {
    this.timers.forEach((timer) => clearTimeout(timer))
    this.timers.clear()
  }

  private now = (): number => (this.deps.now ?? Date.now)()

  private async handOver(sessionId: string, turnItemId: string): Promise<void> {
    const host = this.deps.host()
    const cut = await (await host?.journalReads(sessionId))?.usageLimitCut()
    const limited = host?.deps.store.getRecord(sessionId)
    if (!host || !limited || cut?.turnItemId !== turnItemId) {
      return
    }
    this.noteLimit(limited.provider, cut)
    const chosen = this.targetOf(host, limited, cut)
    if (
      !chosen ||
      !(await this.deps.agentInstalled(chosen)) ||
      // Another account of the same agent, where the person allowed that, comes first.
      (await host.usageLimitContinue.awaitLimitSwitch(sessionId, turnItemId)) === 'moved'
    ) {
      return
    }
    const record = host.deps.store.getRecord(sessionId)
    if (!record || this.targetOf(host, record, cut) !== chosen) {
      return
    }
    const claim = await connectorClaimFor(sessionId, { turnId: turnItemId, kind: 'usage_limit' })
    const sent = await host.send(
      { callerKey: STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER },
      {
        ...structuredAgentSessionMessageSendMutation({
          sessionId,
          clientOperationId: this.operationId(sessionId, turnItemId),
          expectedRuntimeFence: record.lease.runtimeFence,
          body: {
            kind: 'message',
            role: 'user',
            origin: 'restart-continuation',
            blocks: [{ type: 'text', text: AGENT_SESSION_LIMIT_HANDOVER_MESSAGE }],
            ...(claim ? { connectorClaim: claim } : {})
          },
          targetSelection: { agent: chosen },
          failedTurnContinuationOfTurnItemId: turnItemId
        }),
        continuation: true
      }
    )
    // A refusal leaves the chat as it was: it still resumes when the limit resets.
    if (sent.ok && !sent.replayed) {
      await writeStructuredAgentSessionCerudenNote(
        host,
        sessionId,
        `${RESTART_CONTINUATION_ROW_PREFIX}limit:${turnItemId}`,
        {
          kind: 'status',
          text: limitHandoverNote(agentName(limited.provider), agentName(chosen)),
          tone: 'notice'
        }
      )
    }
  }

  private targetOf(
    host: LimitHandoverHost,
    record: AgentSessionRecord,
    cut: NativeChatUsageLimitCut
  ): string | null {
    const agent = this.deps.targetFor(record)
    return agent &&
      agent !== record.provider &&
      (this.limitedUntil.get(agent) ?? 0) <= this.now() &&
      (cut.resetsAt === undefined ||
        cut.resetsAt - this.now() >= LIMIT_HANDOVER_SHORTEST_WAIT_MS) &&
      !this.deps.heldElsewhere(record) &&
      isUsageLimitChatOpen(host.deps.store, record.sessionId)
      ? agent
      : null
  }

  private noteLimit(agent: string, cut: NativeChatUsageLimitCut): void {
    // A limit on one model leaves the agent's others working.
    if (cut.resetsAt !== undefined && cut.window !== 'weeklyModel') {
      this.limitedUntil.set(agent, cut.resetsAt)
    }
  }

  private operationId(sessionId: string, turnItemId: string): string {
    const cut = createHash('sha256')
      .update(JSON.stringify(['limit', sessionId, turnItemId]))
      .digest('hex')
    return `${Math.trunc(this.now()).toString().padStart(13, '0')}-${cut.slice(0, 32)}`
  }
}
