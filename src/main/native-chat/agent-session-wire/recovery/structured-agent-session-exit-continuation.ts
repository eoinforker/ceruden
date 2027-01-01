// Restart an agent whose process died mid-turn while Ceruden kept running, a bounded number of times.

import { createHash } from 'node:crypto'
import {
  AGENT_SESSION_EXIT_CONTINUATION_MESSAGE,
  AGENT_SESSION_EXIT_CONTINUATION_NOTE,
  AGENT_SESSION_EXIT_CONTINUATION_SPENT_NOTE
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-exit-continuation'
import { RESTART_CONTINUATION_ROW_PREFIX } from '../../../../shared/agent-session/lifecycle/stopping/agent-session-stop-row-identity'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import type { StructuredAgentSessionRequestFailure } from '../observations/structured-agent-session-request-failures'
import { writeStructuredAgentSessionCerudenNote } from '../structured-agent-session-ceruden-note'
import { connectorClaimFor } from './structured-agent-session-connector-claims'
import { STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER } from './structured-agent-session-restart-resume-wiring'
import { isUsageLimitChatOpen } from './structured-agent-session-usage-limit-disposition'

/** Tries before the next message from anyone else. */
export const EXIT_CONTINUATION_LIMIT = 2
const EXIT_CONTINUATION_DELAY_MS = 1_500
const EXIT_SETTLE_WAIT_MS = 5_000
const EXIT_SETTLE_POLL_MS = 150

type ExitContinuationHost = Pick<
  StructuredAgentSessionHost,
  'deps' | 'conversation' | 'journalReads' | 'send'
>

export type ExitContinuationDeps = {
  host: () => ExitContinuationHost | null
  enabled: () => boolean
  /** Someone else already answers for this chat's work, such as the agent that dispatched it. */
  heldElsewhere: (record: AgentSessionRecord) => boolean
  logger: StructuredAgentSessionLogger
  now?: () => number
  delayMs?: number
}

/** An agent that ran, took a turn, and then died on its own. */
export function isExitCutTurn(
  failure: Pick<StructuredAgentSessionRequestFailure, 'kind' | 'outcome' | 'death'>
): boolean {
  const { death } = failure
  return (
    failure.kind === 'turn' &&
    failure.outcome === 'interruption' &&
    death?.cause === 'exit' &&
    !death.duringStartup &&
    !death.outcomeLost &&
    (death.failure === undefined || death.failure.kind === 'providerExited')
  )
}

export class StructuredAgentSessionExitContinuation {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly generations = new Map<string, number>()
  private readonly tries = new Map<string, number>()

  constructor(private readonly deps: ExitContinuationDeps) {}

  onRequestFailure = (failure: StructuredAgentSessionRequestFailure): void => {
    if (!isExitCutTurn(failure) || !this.deps.enabled()) {
      return
    }
    const { sessionId, id } = failure
    const generation = (this.generations.get(sessionId) ?? 0) + 1
    this.generations.set(sessionId, generation)
    clearTimeout(this.timers.get(sessionId))
    // The delay lets a stop or a message sent as the agent died win.
    const timer = setTimeout(() => {
      this.timers.delete(sessionId)
      void this.continueTurn(sessionId, id, generation).catch(() =>
        this.deps.logger.warn('restarting an agent that exited mid-turn failed', {
          scope: 'exit-continuation',
          sessionId
        })
      )
    }, this.deps.delayMs ?? EXIT_CONTINUATION_DELAY_MS)
    timer.unref?.()
    this.timers.set(sessionId, timer)
  }

  stop(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer)
    }
    this.timers.clear()
    this.generations.clear()
  }

  private async continueTurn(
    sessionId: string,
    turnItemId: string,
    generation: number
  ): Promise<void> {
    const current = () => this.generations.get(sessionId) === generation
    const host = this.deps.host()
    if (!host || !current()) {
      return
    }
    // Wait for dead-generation leftover settlement so the interrupted turn is no longer running.
    const settleDeadline = Date.now() + EXIT_SETTLE_WAIT_MS
    while (current()) {
      const reads = await host.journalReads(sessionId)
      const turn = (await reads.itemDetail(turnItemId))?.body
      if (!turn || readAgentJournalTurn(turn)?.state !== 'running') {
        break
      }
      const remaining = settleDeadline - Date.now()
      if (remaining <= 0) {
        break
      }
      await new Promise((resolve) => {
        const poll = setTimeout(resolve, Math.min(EXIT_SETTLE_POLL_MS, remaining))
        poll.unref?.()
      })
    }
    const record = host.deps.store.getRecord(sessionId)
    if (
      !current() ||
      !record ||
      !this.deps.enabled() ||
      this.deps.heldElsewhere(record) ||
      !isUsageLimitChatOpen(host.deps.store, sessionId)
    ) {
      return
    }
    const prompt = (await (await host.journalReads(sessionId)).promptItem('last'))?.body
    if (!current() || prompt?.kind !== 'message' || prompt.from) {
      // Another agent sent this work and hears of the failure itself.
      return
    }
    const ours =
      prompt.origin === 'restart-continuation' &&
      prompt.blocks.some(
        (block) => block.type === 'text' && block.text === AGENT_SESSION_EXIT_CONTINUATION_MESSAGE
      )
    const tried = ours ? (this.tries.get(sessionId) ?? 1) : 0
    if (tried >= EXIT_CONTINUATION_LIMIT) {
      await this.note(host, sessionId, turnItemId, AGENT_SESSION_EXIT_CONTINUATION_SPENT_NOTE)
      return
    }
    const claim = await connectorClaimFor(sessionId, { turnId: turnItemId, kind: 'restart' })
    const freshRecord = host.deps.store.getRecord(sessionId)
    if (
      !current() ||
      !freshRecord ||
      !this.deps.enabled() ||
      this.deps.heldElsewhere(freshRecord)
    ) {
      return
    }
    const sent = await host.send(
      { callerKey: STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER },
      {
        ...structuredAgentSessionMessageSendMutation({
          sessionId,
          clientOperationId: this.operationId(sessionId, turnItemId),
          expectedRuntimeFence: freshRecord.lease.runtimeFence,
          body: {
            kind: 'message',
            role: 'user',
            origin: 'restart-continuation',
            blocks: [{ type: 'text', text: AGENT_SESSION_EXIT_CONTINUATION_MESSAGE }],
            ...(claim ? { connectorClaim: claim } : {})
          },
          failedTurnContinuationOfTurnItemId: turnItemId
        }),
        continuation: true
      }
    )
    // A refusal means the chat moved on, or its exit notice already says what to do.
    if (sent.ok && !sent.replayed) {
      this.tries.set(sessionId, tried + 1)
      await this.note(host, sessionId, turnItemId, AGENT_SESSION_EXIT_CONTINUATION_NOTE)
    }
  }

  private operationId(sessionId: string, turnItemId: string): string {
    const at = Math.trunc((this.deps.now ?? Date.now)())
      .toString()
      .padStart(13, '0')
    const cut = createHash('sha256')
      .update(JSON.stringify([sessionId, turnItemId]))
      .digest('hex')
    return `${at}-${cut.slice(0, 32)}`
  }

  private note(
    host: ExitContinuationHost,
    sessionId: string,
    turnItemId: string,
    text: string
  ): Promise<void> {
    return writeStructuredAgentSessionCerudenNote(
      host,
      sessionId,
      `${RESTART_CONTINUATION_ROW_PREFIX}exit:${turnItemId}`,
      { kind: 'status', text, tone: 'notice' }
    )
  }
}
