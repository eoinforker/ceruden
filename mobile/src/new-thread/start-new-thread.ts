import { LOCAL_EXECUTION_HOST_ID } from '../../../src/shared/execution-host/execution-host'
import { translate } from '../i18n/mobile-i18n'
import { randomV4Uuid } from '../platform/random-v4-uuid'
import { readHostStatusReply } from '../query/host-status-query'
import { reserveMobileAgentLaunch } from '../session/agent-launch/mobile-agent-launch-reservation'
import {
  AGENT_LAUNCH_UPDATE_REQUIRED_MESSAGE,
  launchAgentInExistingWorkspace,
  supportsMobileExistingAgentLaunch
} from '../session/agent-launch/mobile-existing-agent-launch'
import {
  hostRefusesOtherRuntimeWorkspace,
  loadMobileAgentLaunchContext,
  newTabAgentOptionsFrom
} from '../session/agent-launch/mobile-new-tab-agent-loader'
import { launchedAgentOpens } from '../session/agent-launch/mobile-prompted-agent-launch'
import { readProbedHostCapabilities } from '../transport/connection/host-status-probe-operations'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import { scopeRpcClientToExecutionHost } from '../worktree/execution-hosts/execution-host-scoped-rpc-client'
import type { NewThreadPlace } from './new-thread-places'

export type NewThreadResult =
  | { kind: 'started'; paneKey: string | null }
  | { kind: 'failed'; message: string }

async function launch(paired: RpcClient, place: NewThreadPlace): Promise<NewThreadResult> {
  const local = place.exec === LOCAL_EXECUTION_HOST_ID
  const client = local ? paired : scopeRpcClientToExecutionHost(paired, place.exec)
  const hostCapabilities = readProbedHostCapabilities(await readHostStatusReply(client))
  if (hostCapabilities && !supportsMobileExistingAgentLaunch(hostCapabilities)) {
    return { kind: 'failed', message: AGENT_LAUNCH_UPDATE_REQUIRED_MESSAGE }
  }
  const { settings, detectedAgents } = await loadMobileAgentLaunchContext({
    client,
    worktreeId: place.worktreeId,
    hostRefusesOtherRuntime: hostRefusesOtherRuntimeWorkspace(hostCapabilities),
    ...(local ? {} : { executionHostId: place.exec })
  })
  // The computer's default agent leads its list.
  const [option] = newTabAgentOptionsFrom(settings, detectedAgents)
  if (!option) {
    return {
      kind: 'failed',
      message: translate(
        'newThread.noAgent',
        'No agent found on this computer. Install one there, such as Claude Code, and try again.'
      )
    }
  }
  const launched = await launchAgentInExistingWorkspace({
    client,
    hostCapabilities,
    worktreeId: place.worktreeId,
    agent: option.agent,
    // A thread is a chat wherever the agent has one.
    nativeChatDefault: true,
    reservation: reserveMobileAgentLaunch(option.agent, hostCapabilities, randomV4Uuid)
  })
  if (launched.kind === 'launched') {
    return { kind: 'started', paneKey: launchedAgentOpens(launched.result).paneKey }
  }
  return {
    kind: 'failed',
    message:
      launched.kind === 'unsupported' ? AGENT_LAUNCH_UPDATE_REQUIRED_MESSAGE : launched.message
  }
}

/** Starts the computer's default agent as a new chat in `place`. */
export function startNewThread(
  client: RpcClient | null,
  place: NewThreadPlace | null
): Promise<NewThreadResult> {
  const failed: NewThreadResult = {
    kind: 'failed',
    message: translate('newThread.failed', 'Couldn’t start a thread. Try again.')
  }
  return client && place ? launch(client, place).catch(() => failed) : Promise.resolve(failed)
}
