import { useCallback, useEffect, useRef } from 'react'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { callStructuredAgentSession } from '@/runtime/native-chat/requests/structured-agent-session-call'

/** Harmonized just below VIEWED_IDLE_AGENT_MS (12.5 s) so typing re-warms immediately after idle retirement. */
const ASK_AGAIN_MS = 12_000

/** Starts the chat's agent on new-chat open (when eager) or as a message is typed. Older hosts ignore it. */
export function useStructuredAgentSessionWarm(
  target: RuntimeClientTarget,
  sessionId: string,
  options?: {
    ready?: boolean
    eager?: boolean
  }
): () => void {
  const ready = options?.ready ?? true
  const eager = options?.eager ?? false
  const askedAt = useRef({ sessionId: '', at: 0 })
  const eagerWarmedSessionId = useRef<string | null>(null)
  const warm = useCallback(() => {
    if (!ready) {
      return
    }
    const now = Date.now()
    if (askedAt.current.sessionId === sessionId && now - askedAt.current.at < ASK_AGAIN_MS) {
      return
    }
    askedAt.current = { sessionId, at: now }
    callStructuredAgentSession(target, 'agentSession.warm', { sessionId }).catch(() => {
      if (askedAt.current.sessionId === sessionId && askedAt.current.at === now) {
        askedAt.current = { sessionId: '', at: 0 }
      }
    })
  }, [ready, sessionId, target])

  useEffect(() => {
    // Warm at most once per session on mount/open so idle retirement at VIEWED_IDLE_AGENT_MS stays retired.
    if (!eager || !ready || eagerWarmedSessionId.current === sessionId) {
      return
    }
    eagerWarmedSessionId.current = sessionId
    warm()
  }, [eager, ready, sessionId, warm])

  return warm
}
