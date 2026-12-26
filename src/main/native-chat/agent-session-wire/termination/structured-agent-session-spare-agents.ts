import { DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES } from '../../../../shared/native-chat/settings/native-chat-idle-stop'
import type { StructuredAgentSessionIdleSweepDeps } from './structured-agent-session-idle-sweep'

export const SPARE_AGENT_IDLE_MS = 60_000
/** Someone moving between a couple of chats finds their agents still running. */
const KEPT_READY = 2

/** Idle agents beyond the newest few, whose chats nobody has open; the next message starts one again. */
export function spareAgents(
  deps: Pick<
    StructuredAgentSessionIdleSweepDeps,
    'sessions' | 'now' | 'viewed' | 'mayWakeItself' | 'hasOpenDispatch' | 'childWorkOpen'
  >,
  idleWindow: (sessionId: string) => number | null
): string[] {
  const idle: { id: string; at: number }[] = []
  for (const [id, { child }] of deps.sessions) {
    const window = idleWindow(id)
    if (
      child &&
      child.phase !== 'starting' &&
      // A longer window, or Never, is someone asking for their agents to stay.
      window !== null &&
      window <= DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES * 60_000 &&
      !deps.viewed?.(id) &&
      !deps.mayWakeItself?.(id) &&
      !deps.childWorkOpen(id) &&
      !deps.hasOpenDispatch(id)
    ) {
      idle.push({ id, at: deps.sessions.lastActivityAt(id) ?? deps.now() })
    }
  }
  return idle
    .sort((a, b) => b.at - a.at)
    .slice(KEPT_READY)
    .filter(({ at }) => deps.now() - at >= SPARE_AGENT_IDLE_MS)
    .map(({ id }) => id)
}
