import type { AgentSessionResumeTrigger } from '../../../../shared/agent-session/lifecycle/resume/agent-session-resume-marker'
import {
  detachProviderRelayForQuit,
  hasAttachedProviderRelay,
  providerRelayHandedOffAtQuit,
  providerRelayReattached
} from '../../../provider-relay/app-provider-relays'
import { keptProviderRelay } from '../../../provider-relay/provider-relay-launch-inventory'
import { copyJournalCurrentWorkAuthority } from '../../agent-session-journal/journal-observer-read'
import { captureHostStructuredAgentSessionWork } from '../observations/structured-agent-session-read-work'
import type {
  StructuredAgentSessionHostDeps,
  StructuredAgentSessionHostSession,
  StructuredAgentSessionProviderChild
} from '../host/structured-agent-session-host-types'
import type { StructuredAgentSessionHostRuntimeState } from '../host/structured-agent-session-host-runtime-state'
import { runningRootTurnItemId } from './structured-agent-session-ceruden-stop-row'

/** Long enough to quit and come straight back to a running agent. */
const IDLE_AFTER_QUIT_MS = 5 * 60_000

/** Quit hands this chat's agent to the terminal daemon, which keeps it running, instead of stopping it. */
export function quitKeepsStructuredAgent(
  sessionId: string,
  child: Pick<StructuredAgentSessionProviderChild, 'phase' | 'close'> | null | undefined
): boolean {
  if (!child || child.close) {
    return false
  }
  // A kept agent still reopening goes back to the daemon; any other start is stopped.
  if (child.phase === 'starting' && !providerRelayReattached(sessionId)) {
    return false
  }
  return providerRelayHandedOffAtQuit(sessionId) || hasAttachedProviderRelay(sessionId)
}

/** A start with no child yet is aborted by quit, unless it is reattaching an agent the daemon kept. */
export function quitKeepsStartingStructuredAgent(sessionId: string): boolean {
  return keptProviderRelay(sessionId) !== undefined || providerRelayReattached(sessionId)
}

type QuitDetachContext = {
  deps: Pick<StructuredAgentSessionHostDeps, 'adapter' | 'store'>
  runtimeState: Pick<
    StructuredAgentSessionHostRuntimeState,
    'currentEventSink' | 'hasDeliveryWork' | 'hasPendingIngress'
  >
  sessions: Map<string, StructuredAgentSessionHostSession>
}

/** True when a relayed agent has zero proven open work on normal quit and should stop rather than linger. */
export async function isIdleRelayedAgentForNormalQuit(
  context: QuitDetachContext,
  sessionId: string,
  session: StructuredAgentSessionHostSession,
  open: Record<string, string[][]> | null
): Promise<boolean> {
  if (
    open === null ||
    Object.values(open).some((entries) => entries.length > 0) ||
    context.deps.adapter.holdsDispatch?.(sessionId) === true ||
    context.runtimeState.hasDeliveryWork(sessionId) ||
    context.runtimeState.hasPendingIngress(sessionId)
  ) {
    return false
  }
  const authority = copyJournalCurrentWorkAuthority(
    captureHostStructuredAgentSessionWork(
      { store: context.deps.store, sessions: context.sessions },
      sessionId,
      session.journal
    )
  )
  if (authority.handingOver.length > 0 || (authority.child?.heldSends?.length ?? 0) > 0) {
    return false
  }
  const answer = await session.journal.reads.work({ authority, operation: { kind: 'child-work' } })
  return (
    answer.result.kind === 'child-work' && !answer.result.working && !answer.result.actionablePrompt
  )
}

/** A relayed agent keeps working under the terminal daemon; proven-idle agents stop on normal quit. */
export async function detachKeptAgentUnderSerialize(
  context: QuitDetachContext,
  sessionId: string,
  trigger: AgentSessionResumeTrigger
): Promise<boolean> {
  const session = context.sessions.get(sessionId)
  if (!session || !quitKeepsStructuredAgent(sessionId, session.child)) {
    return false
  }
  // A kept agent still reopening has unknown work, so the daemon never idle-stops it.
  const reopening = session.child?.phase === 'starting'
  // Already handed back this quit (a close during the quit did it): still nothing ends here.
  const handedOff = providerRelayHandedOffAtQuit(sessionId)
  const working = !reopening && (await runningRootTurnItemId(session.journal)) !== null
  const open = reopening ? null : (context.deps.adapter.relayOpenWork?.(sessionId, working) ?? null)
  const mayWakeItself = context.deps.adapter.mayWakeItself?.(sessionId) === true
  if (
    trigger === 'quit' &&
    !reopening &&
    !handedOff &&
    !working &&
    !mayWakeItself &&
    (await isIdleRelayedAgentForNormalQuit(context, sessionId, session, open))
  ) {
    return false
  }
  // A timer of its own lives in its process and can be set for the next day.
  const quiet = mayWakeItself ? { atLeastMs: 24 * 60 * 60_000 } : { atMostMs: IDLE_AFTER_QUIT_MS }
  if (!handedOff && !(await detachProviderRelayForQuit(sessionId, open, quiet))) {
    return false
  }
  // The agent goes on: what the adapter would still write here (its own teardown settling the turn,
  // lines read past the last ack) is dropped, and the unacked lines replay at the next launch.
  const sink = context.runtimeState.currentEventSink(sessionId)
  const landed = sink?.drained()
  sink?.close()
  await landed
  return true
}
