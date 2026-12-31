import type { projectStructuredAgentSessionStatusState } from '../../../shared/agent-session/view/structured-agent-session-projection'
import type { AgentSessionFailureFact } from '../../../shared/agent-session/failures/agent-session-failure'

export type JournalStatusState = ReturnType<typeof projectStructuredAgentSessionStatusState> & {
  /** Why the settled latest request failed, typed; absent unless its verdict is a failure. */
  turnFailure?: AgentSessionFailureFact
  /** The newest answer is a bot's quiet marker. */
  quietAnswer?: true
  /** Set by the host: the latest request ended in a way its host keeps quiet. */
  quiet?: true
}
