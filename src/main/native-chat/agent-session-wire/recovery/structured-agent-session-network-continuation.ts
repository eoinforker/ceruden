// Retry a turn ended by a transient network or upstream gateway failure, with bounded backoff.

import { createHash } from 'node:crypto'
import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import {
  AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE,
  AGENT_SESSION_NETWORK_CONTINUATION_NOTE,
  AGENT_SESSION_NETWORK_CONTINUATION_SPENT_NOTE
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-network-continuation'
import { RESTART_CONTINUATION_ROW_PREFIX } from '../../../../shared/agent-session/lifecycle/stopping/agent-session-stop-row-identity'
import { structuredAgentSessionMessageSendMutation } from '../../../../shared/agent-session/requests/structured-agent-session-send-mutation'
import type { StructuredAgentSessionHost } from '../host/structured-agent-session-host'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import type { StructuredAgentSessionRequestFailure } from '../observations/structured-agent-session-request-failures'
import { writeStructuredAgentSessionCerudenNote } from '../structured-agent-session-ceruden-note'
import { connectorClaimFor } from './structured-agent-session-connector-claims'
import {
  isTransientNetworkFailureText,
  isTransientNetworkTurnFailure
} from './structured-agent-session-network-failure'
import { STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER } from './structured-agent-session-restart-resume-wiring'
import { isUsageLimitChatOpen } from './structured-agent-session-usage-limit-disposition'

export { isTransientNetworkFailureText, isTransientNetworkTurnFailure }

/** Escalating backoff totaling 37 s so retries outlast a full 30 s network blackout. */
export const NETWORK_CONTINUATION_DELAYS_MS = [5_000, 12_000, 20_000] as const

/** Tries before the next message from anyone else. */
export const NETWORK_CONTINUATION_LIMIT = NETWORK_CONTINUATION_DELAYS_MS.length

const PENDING_OUTPUT_WAIT_MS = 2_000
const PENDING_OUTPUT_POLL_MS = 50

type NetworkContinuationHost = Pick<
  StructuredAgentSessionHost,
  'deps' | 'conversation' | 'journalReads' | 'send'
>

export type NetworkContinuationDeps = {
  host: () => NetworkContinuationHost | null
  enabled: () => boolean
  /** Someone else already answers for this chat's work, such as the agent that dispatched it. */
  heldElsewhere: (record: AgentSessionRecord) => boolean
  logger: StructuredAgentSessionLogger
  now?: () => number
  retryDelaysMs?: readonly number[]
}

function sleepAbortable(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) {
    return Promise.resolve(false)
  }
  if (ms <= 0) {
    return Promise.resolve(true)
  }
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer)
      resolve(false)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve(true)
    }, ms)
    timer.unref?.()
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export class StructuredAgentSessionNetworkContinuation {
  private readonly pending = new Map<string, AbortController>()
  private readonly tries = new Map<string, number>()

  constructor(private readonly deps: NetworkContinuationDeps) {}

  onRequestFailure = (failure: StructuredAgentSessionRequestFailure): void => {
    if (failure.kind !== 'turn' || failure.outcome !== 'failure' || !this.deps.enabled()) {
      return
    }
    const { sessionId } = failure
    this.pending.get(sessionId)?.abort()
    const controller = new AbortController()
    this.pending.set(sessionId, controller)
    const pendingOutput = failure.capturePendingOutput?.()
    const superseded = failure.turn?.superseded
    const onSuperseded = () => controller.abort()
    if (superseded?.aborted) {
      controller.abort()
    } else {
      superseded?.addEventListener('abort', onSuperseded, { once: true })
    }
    void this.handleFailure(failure, pendingOutput, controller.signal)
      .catch(() =>
        this.deps.logger.warn('retrying a turn after a transient network failure failed', {
          scope: 'network-continuation',
          sessionId
        })
      )
      .finally(() => {
        superseded?.removeEventListener('abort', onSuperseded)
        if (this.pending.get(sessionId) === controller) {
          this.pending.delete(sessionId)
        }
      })
  }

  stop(): void {
    for (const controller of this.pending.values()) {
      controller.abort()
    }
    this.pending.clear()
  }

  private async handleFailure(
    failure: StructuredAgentSessionRequestFailure,
    pendingOutput: (() => boolean) | undefined,
    signal: AbortSignal
  ): Promise<void> {
    const { sessionId, id: turnItemId } = failure
    // Let the provider's failure status row queue behind turn settlement before reading.
    await new Promise((resolve) => setImmediate(resolve))
    if (signal.aborted) {
      return
    }
    const deadline = Date.now() + PENDING_OUTPUT_WAIT_MS
    while (pendingOutput?.()) {
      const remaining = deadline - Date.now()
      if (
        remaining <= 0 ||
        !(await sleepAbortable(Math.min(PENDING_OUTPUT_POLL_MS, remaining), signal))
      ) {
        break
      }
    }
    if (signal.aborted) {
      return
    }
    const snapshot = await failure.read()
    if (
      signal.aborted ||
      !snapshot ||
      snapshot.sessionId !== sessionId ||
      !isTransientNetworkTurnFailure(snapshot, turnItemId)
    ) {
      return
    }
    const preCheck = await this.checkEligibility(sessionId, turnItemId)
    if (signal.aborted || !preCheck) {
      return
    }
    const delays = this.deps.retryDelaysMs ?? NETWORK_CONTINUATION_DELAYS_MS
    if (preCheck.tried >= delays.length) {
      await this.note(
        preCheck.host,
        sessionId,
        turnItemId,
        AGENT_SESSION_NETWORK_CONTINUATION_SPENT_NOTE
      )
      return
    }
    const delayMs = delays[preCheck.tried]!
    if (!(await sleepAbortable(delayMs, signal))) {
      return
    }
    const ready = await this.checkEligibility(sessionId, turnItemId)
    if (signal.aborted || !ready || ready.tried >= delays.length) {
      return
    }
    const claim = await connectorClaimFor(sessionId, { turnId: turnItemId, kind: 'restart' })
    if (signal.aborted) {
      return
    }
    const sent = await ready.host.send(
      { callerKey: STRUCTURED_AGENT_SESSION_RESTART_CONTINUATION_CALLER },
      {
        ...structuredAgentSessionMessageSendMutation({
          sessionId,
          clientOperationId: this.operationId(sessionId, turnItemId),
          expectedRuntimeFence: ready.record.lease.runtimeFence,
          body: {
            kind: 'message',
            role: 'user',
            origin: 'restart-continuation',
            blocks: [{ type: 'text', text: AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE }],
            ...(claim ? { connectorClaim: claim } : {})
          },
          failedTurnContinuationOfTurnItemId: turnItemId
        }),
        continuation: true
      }
    )
    // A refusal means the chat moved on or the person stopped it.
    if (sent.ok && !sent.replayed) {
      this.tries.set(sessionId, ready.tried + 1)
      await this.note(ready.host, sessionId, turnItemId, AGENT_SESSION_NETWORK_CONTINUATION_NOTE)
    }
  }

  private async checkEligibility(
    sessionId: string,
    turnItemId: string
  ): Promise<{ host: NetworkContinuationHost; record: AgentSessionRecord; tried: number } | null> {
    const host = this.deps.host()
    const record = host?.deps.store.getRecord(sessionId)
    if (
      !host ||
      !record ||
      !this.deps.enabled() ||
      this.deps.heldElsewhere(record) ||
      !isUsageLimitChatOpen(host.deps.store, sessionId)
    ) {
      return null
    }
    const reads = await host.journalReads(sessionId)
    const usageLimitCut = await reads.usageLimitCut()
    if (usageLimitCut?.turnItemId === turnItemId) {
      return null
    }
    const prompt = (await reads.promptItem('last'))?.body
    if (prompt?.kind !== 'message' || prompt.from) {
      return null
    }
    const ours =
      prompt.origin === 'restart-continuation' &&
      prompt.blocks.some(
        (block) =>
          block.type === 'text' && block.text === AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE
      )
    const tried = ours ? (this.tries.get(sessionId) ?? 1) : 0
    return { host, record, tried }
  }

  private operationId(sessionId: string, turnItemId: string): string {
    const at = Math.trunc((this.deps.now ?? Date.now)())
      .toString()
      .padStart(13, '0')
    const cut = createHash('sha256')
      .update(JSON.stringify(['network', sessionId, turnItemId]))
      .digest('hex')
    return `${at}-${cut.slice(0, 32)}`
  }

  private note(
    host: NetworkContinuationHost,
    sessionId: string,
    turnItemId: string,
    text: string
  ): Promise<void> {
    return writeStructuredAgentSessionCerudenNote(
      host,
      sessionId,
      `${RESTART_CONTINUATION_ROW_PREFIX}network:${turnItemId}`,
      { kind: 'status', text, tone: 'notice' }
    )
  }
}
