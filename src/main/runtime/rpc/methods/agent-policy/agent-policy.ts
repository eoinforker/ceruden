// The owner's approval policy over agent tool calls: rules, held approvals and the audit log.
import { defineMethod } from '../../core'
import {
  AgentApprovalResolve,
  AgentAuditPage,
  AgentPolicySet
} from '../../../../../shared/rpc-contract/agent-policy/agent-policy-params'
import { readHostEntries } from '../../../../mcp-servers/mcp-host-list'
import { mcpHostListFolder } from '../../../../mcp-servers/mcp-host-list-folder'
import { agentPolicyService } from '../../../../agent-policy/agent-policy-service'

/** Calls are recorded by server or credential id; these are the names people know them by. */
async function hostServerNames(): Promise<Record<string, string>> {
  const read = await readHostEntries(mcpHostListFolder()).catch(() => null)
  const names: Record<string, string> = {}
  for (const { id, server } of read?.entries ?? []) {
    names[id] = server.name
    if ('url' in server && server.credential) {
      names[server.credential] = server.name
    }
  }
  return names
}

export const AGENT_POLICY_METHODS = [
  defineMethod({
    name: 'agentPolicy.get',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async () => agentPolicyService().store.read()
  }),
  defineMethod({
    name: 'agentPolicy.set',
    permission: 'settings-write',
    share: 'not-shared',
    params: AgentPolicySet,
    handler: async (params) => agentPolicyService().store.write(params)
  }),
  defineMethod({
    name: 'agentPolicy.approvals.list',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async () => ({ approvals: await agentPolicyService().approvals.list() })
  }),
  defineMethod({
    name: 'agentPolicy.approvals.resolve',
    permission: 'settings-write',
    share: 'not-shared',
    params: AgentApprovalResolve,
    handler: async (params) => {
      const service = agentPolicyService()
      const resolved = params.approve
        ? await service.approve(params.id, params.scope ?? 'once')
        : await service.deny(params.id)
      return { resolved: resolved !== null }
    }
  }),
  defineMethod({
    name: 'agentPolicy.audit.page',
    permission: 'settings-write',
    share: 'not-shared',
    params: AgentAuditPage,
    handler: async (params) => ({
      ...(await agentPolicyService().audit.page(params.offset ?? 0, params.limit ?? 100)),
      names: await hostServerNames()
    })
  }),
  defineMethod({
    name: 'agentPolicy.audit.verify',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async () => agentPolicyService().audit.verify()
  })
]
