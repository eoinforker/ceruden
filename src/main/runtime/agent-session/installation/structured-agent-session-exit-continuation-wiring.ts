import type { AgentSessionRecord } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import type { StructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-host'
import type { StructuredAgentSessionRequestFailure } from '../../../native-chat/agent-session-wire/observations/structured-agent-session-request-failures'
import { StructuredAgentSessionExitContinuation } from '../../../native-chat/agent-session-wire/recovery/structured-agent-session-exit-continuation'
import { StructuredAgentSessionLimitHandover } from '../../../native-chat/agent-session-wire/recovery/structured-agent-session-limit-handover'
import { StructuredAgentSessionNetworkContinuation } from '../../../native-chat/agent-session-wire/recovery/structured-agent-session-network-continuation'
import type { StructuredAgentSessionRuntimeDeps } from './structured-agent-session-runtime-contract'

/** Restarts agents that die mid-turn, retries transient network drops, and hands limited chats on. */
export function createExitContinuation(
  deps: StructuredAgentSessionRuntimeDeps,
  isReadOnly: (sessionId: string) => boolean,
  host: () => StructuredAgentSessionHost | null
): { onRequestFailure: (failure: StructuredAgentSessionRequestFailure) => void; stop: () => void } {
  const heldElsewhere = (record: AgentSessionRecord): boolean =>
    isReadOnly(record.sessionId) ||
    deps.hasOpenDispatch?.(record) === true ||
    deps.hasActiveWorkerDispatch?.(record.sessionId) === true
  const enabled = (): boolean => deps.restartsAfterExit?.() ?? false
  const handover = new StructuredAgentSessionLimitHandover({
    host,
    targetFor: (record) => deps.limitHandoverAgent?.(record) ?? null,
    agentInstalled: (agent) => deps.isChatAgentInstalled?.(agent) ?? Promise.resolve(false),
    heldElsewhere,
    logger: deps.logger
  })
  const continuation = new StructuredAgentSessionExitContinuation({
    host,
    enabled,
    heldElsewhere,
    logger: deps.logger
  })
  const networkContinuation = new StructuredAgentSessionNetworkContinuation({
    host,
    enabled,
    heldElsewhere,
    logger: deps.logger
  })
  return {
    onRequestFailure: (failure) => {
      deps.onRequestFailure?.(failure)
      continuation.onRequestFailure(failure)
      networkContinuation.onRequestFailure(failure)
      handover.onRequestFailure(failure)
    },
    stop: () => {
      continuation.stop()
      networkContinuation.stop()
      handover.stop()
    }
  }
}
