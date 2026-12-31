import { defineMethod } from '../../../core'
import { requireInstalledStructuredHost } from '../creation/structured-agent-session-gate'
import { WarmParams } from '../../../../../../shared/rpc-contract/structured-agent-session/structured-agent-session-params'

/** Someone began a message: start the chat's agent now, so the send doesn't wait for it. */
export const STRUCTURED_AGENT_SESSION_WARM_METHOD = defineMethod({
  name: 'agentSession.warm',
  permission: 'workspace',
  share: 'not-shared',
  params: WarmParams,
  handler: async (params, ctx) => {
    const host = await requireInstalledStructuredHost(ctx, params.sessionId)
    // Not awaited: a refused start is the send's to report, which starts the agent again.
    void host.mutations.warmAgent(params.sessionId)
    return { ok: true as const }
  }
})
