import type { StructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-host'
import type { CerudenRuntimeService } from '../../ceruden-runtime'

/** Automatic close requires a background chat with no teammate tab or draft to retire. */
export function isHeldInChatTab(
  store: Pick<StructuredAgentSessionHost['deps']['store'], 'isSessionInBackground'>,
  sessionId: string,
  runtime?: Pick<CerudenRuntimeService, 'chatTabPeople'>,
  teammateTabs?: ReadonlySet<string>
): boolean {
  return (
    !store.isSessionInBackground(sessionId) ||
    (teammateTabs
      ? teammateTabs.has(sessionId)
      : (runtime?.chatTabPeople(sessionId).some((person) => person !== 'owner') ?? false))
  )
}
