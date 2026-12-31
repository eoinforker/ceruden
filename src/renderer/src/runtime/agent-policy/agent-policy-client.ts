// A host's approval rules (`agentPolicy.*`), read and changed on the host Settings has picked.
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type {
  ActionClass,
  PolicyDefaults,
  PolicyEffect,
  PolicyRule
} from '../../../../shared/agent-policy/agent-action-policy'
import { callRuntimeRpc } from '../rpc/calls/runtime-rpc-call'

export type ApprovalAnswer = 'once' | 'hour' | 'always' | 'deny'

export type AgentPolicy = { enabled: boolean; rules: PolicyRule[]; defaults: PolicyDefaults }

export type WaitingApproval = {
  id: string
  agentId: string
  integration: string
  action: string
  actionClass: ActionClass
  agentName: string | null
  integrationName: string | null
  argsPreview: string
  createdAt: string
}

export type AgentActivityEntry = {
  ts: string
  agentId: string
  integration: string
  action: string
  actionClass: ActionClass
  decision: PolicyEffect
  outcome: 'forwarded' | 'blocked' | 'held-for-approval' | 'approved' | 'denied'
  hash: string
}

export type ActivityCheck = { ok: boolean; entries: number; brokenAt: number | null }

export const readAgentPolicy = (target: RuntimeClientTarget): Promise<AgentPolicy> =>
  callRuntimeRpc(target, 'agentPolicy.get', null)

export const writeAgentPolicy = (
  target: RuntimeClientTarget,
  policy: AgentPolicy
): Promise<unknown> => callRuntimeRpc(target, 'agentPolicy.set', policy)

export const listWaitingApprovals = async (
  target: RuntimeClientTarget
): Promise<WaitingApproval[]> =>
  (
    await callRuntimeRpc<{ approvals: WaitingApproval[] }>(
      target,
      'agentPolicy.approvals.list',
      null
    )
  ).approvals

export const resolveApproval = (
  target: RuntimeClientTarget,
  id: string,
  answer: ApprovalAnswer
): Promise<{ resolved: boolean }> =>
  callRuntimeRpc(
    target,
    'agentPolicy.approvals.resolve',
    answer === 'deny' ? { id, approve: false } : { id, approve: true, scope: answer }
  )

export const readAgentActivity = (
  target: RuntimeClientTarget,
  limit: number
): Promise<{ entries: AgentActivityEntry[]; total: number; names: Record<string, string> }> =>
  callRuntimeRpc(target, 'agentPolicy.audit.page', { offset: 0, limit })

export const checkAgentActivity = (target: RuntimeClientTarget): Promise<ActivityCheck> =>
  callRuntimeRpc(target, 'agentPolicy.audit.verify', null)
