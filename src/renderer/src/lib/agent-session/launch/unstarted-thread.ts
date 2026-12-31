import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { SessionOptionDescriptor } from '../../../../../shared/native-chat/input/native-chat-session-options'

/** A chat nothing was sent in yet, which can still move to another project. */
export type UnstartedThread = {
  tabId: string
  sessionId: string
  agent: TuiAgent
  worktreeId: string
  hostId: ExecutionHostId
  options: readonly SessionOptionDescriptor[]
}
