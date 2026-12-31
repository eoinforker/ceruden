import { useCallback, useRef } from 'react'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'

/** An idle agent is stopped after minutes, so typing asks again no more often than this. */
const ASK_AGAIN_MS = 60_000

/** Starts the chat's agent as its message is typed. Older hosts don't know the call; the send starts it. */
export function useStructuredAgentSessionWarm(
  target: RuntimeClientTarget,
  sessionId: string
): () => void {
  const askedAt = useRef({ sessionId: '', at: 0 })
  return useCallback(() => {
    const now = Date.now()
    if (askedAt.current.sessionId === sessionId && now - askedAt.current.at < ASK_AGAIN_MS) {
      return
    }
    askedAt.current = { sessionId, at: now }
    callStructuredAgentSession(target, 'agentSession.warm', { sessionId }).catch(() => undefined)
  }, [sessionId, target])
}
