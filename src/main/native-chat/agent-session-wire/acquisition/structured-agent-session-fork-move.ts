import {
  agentSessionExecutionLocationsEqual,
  type AgentSessionExecutionLocation
} from '../../../../shared/agent-session/lifecycle/agent-session-record'
import type { AgentSessionCapabilities } from '../../../../shared/agent-session/capabilities/agent-session-capabilities'

/** Whether a fork opens in its source's workspace, in another one on the same host, or may not open.
 *  `acrossWorkspaces` is only for callers who may read every chat here: a teammate reaches one
 *  agent's folder. An agent keeps its own copy per folder, so a chat that moves takes Ceruden's. */
export function structuredAgentSessionForkMove(
  source: AgentSessionExecutionLocation,
  target: AgentSessionExecutionLocation,
  acrossWorkspaces: boolean | undefined,
  declared: Pick<AgentSessionCapabilities, 'fork' | 'portableFork'> | null
): 'stays' | 'moves' | 'refused' {
  if (agentSessionExecutionLocationsEqual(source, target)) {
    return 'stays'
  }
  return acrossWorkspaces === true &&
    source.executionHostId === target.executionHostId &&
    source.wslDistro === target.wslDistro &&
    (declared?.fork !== 'tip' || declared.portableFork === true)
    ? 'moves'
    : 'refused'
}
