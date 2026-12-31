import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { DEFAULT_POLICY } from '../../../../../../shared/agent-policy/agent-action-policy'
import { AgentApprovalsGroup } from './AgentApprovalsGroup'

const at = (minutesAgo: number): string => new Date(Date.now() - minutesAgo * 60_000).toISOString()

const entry = (action: string, integration: string, outcome: string, minutesAgo: number) => ({
  ts: at(minutesAgo),
  agentId: 'mcp-host-list',
  integration,
  action,
  actionClass: 'read',
  decision: 'allow',
  outcome,
  hash: `${action}-${minutesAgo}`
})

function answers(enabled: boolean): Record<string, unknown> {
  return {
    'agentPolicy.get': {
      enabled,
      defaults: DEFAULT_POLICY,
      rules: enabled
        ? [
            {
              id: 'r1',
              agentId: 'bot-1',
              agentName: 'Release Helper',
              integration: 'cred-linear',
              integrationName: 'linear',
              action: 'create_issue',
              effect: 'allow'
            }
          ]
        : []
    },
    'agentPolicy.approvals.list': {
      approvals: enabled
        ? [
            {
              id: 'a1',
              agentId: 'bot-1',
              agentName: 'Release Helper',
              integration: 'cred-slack',
              integrationName: 'slack',
              action: 'send_message',
              actionClass: 'send-external',
              argsPreview: JSON.stringify(
                { channel: '#releases', text: '1.4 is out. Notes are in the usual place.' },
                null,
                2
              ),
              createdAt: at(2)
            }
          ]
        : []
    },
    'agentPolicy.audit.page': {
      total: enabled ? 3 : 0,
      names: { 'cred-linear': 'linear', 'cred-slack': 'slack' },
      entries: enabled
        ? [
            entry('send_message', 'cred-slack', 'held-for-approval', 2),
            entry('create_issue', 'cred-linear', 'approved', 9),
            entry('list_issues', 'cred-linear', 'forwarded', 10)
          ]
        : []
    }
  }
}

function install(enabled: boolean): void {
  const known = answers(enabled)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the group makes only runtime calls, answered here.
  window.api.runtime = {
    ...window.api.runtime,
    call: async ({ method }: { method: string }) => ({
      id: 'fixture',
      ok: true,
      result: known[method] ?? null,
      _meta: { runtimeId: 'fixture' }
    })
  } as typeof window.api.runtime
}

const servers = [
  {
    id: 'files-000000001',
    name: 'files',
    detail: 'npx files-server',
    transport: 'command' as const,
    remote: false,
    agentsOff: [],
    workspaces: { later: true, on: [], off: [] },
    sharedProcess: false
  }
]

const render = (): React.JSX.Element => (
  <div className="settings-view-shell space-y-6 bg-background p-6">
    <AgentApprovalsGroup target={{ kind: 'local' }} servers={servers} />
  </div>
)

export const waiting = defineFixture({ width: 720, setup: () => install(true), render })
export const off = defineFixture({ width: 720, setup: () => install(false), render })
