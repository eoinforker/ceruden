// Settings › MCP servers › Approvals: what agents may do through a server without asking, the calls
// waiting on the owner, the answers saved as rules, and a record of what was decided.
import React, { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useNow } from '@/lib/window-activity/use-now'
import {
  ACTION_CLASSES,
  type ActionClass,
  type PolicyEffect,
  type PolicyRule
} from '../../../../../../shared/agent-policy/agent-action-policy'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  checkAgentActivity,
  type ActivityCheck,
  type AgentActivityEntry,
  type AgentPolicy,
  type ApprovalAnswer,
  type WaitingApproval
} from '@/runtime/agent-policy/agent-policy-client'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { botToolErrorMessage } from '@/components/bots/bot-tools-client'
import { SettingsGroup, SettingsGroupScrollRows } from '../../section-layout/SettingsGroup'
import {
  SettingsRow,
  SettingsSegmentedControl,
  SettingsSwitchRow
} from '../../form-controls/SettingsFormControls'
import { mcpServerTitle } from '../mcp-server-words'
import { useAgentApprovals } from './use-agent-approvals'

/** Mirrors MCP_HOST_LIST_RELAY_OWNER: every session that isn't a bot's. */
const SHARED_AGENTS_ID = 'mcp-host-list'

function classWords(kind: ActionClass, t: Translate): { label: string; line: string } {
  switch (kind) {
    case 'read':
      return {
        label: t('settings.mcpServers.approvals.read', 'Look things up'),
        line: t('settings.mcpServers.approvals.readLine', 'Search, list and open.')
      }
    case 'write':
      return {
        label: t('settings.mcpServers.approvals.write', 'Make changes'),
        line: t(
          'settings.mcpServers.approvals.writeLine',
          'Create and edit. Includes anything Ceruden can’t place.'
        )
      }
    case 'destructive':
      return {
        label: t('settings.mcpServers.approvals.destructive', 'Delete things'),
        line: t('settings.mcpServers.approvals.destructiveLine', 'Remove, archive and revoke.')
      }
    case 'send-external':
      return {
        label: t('settings.mcpServers.approvals.send', 'Reach other people'),
        line: t('settings.mcpServers.approvals.sendLine', 'Send, post, publish and invite.')
      }
  }
}

function agentName(item: { agentId?: string; agentName?: string | null }, t: Translate): string {
  if (item.agentName) {
    return item.agentName
  }
  return item.agentId === SHARED_AGENTS_ID
    ? t('settings.mcpServers.approvals.yourAgents', 'Your agents')
    : t('settings.mcpServers.approvals.aBot', 'A bot')
}

function outcomeWords(entry: AgentActivityEntry, t: Translate): string {
  switch (entry.outcome) {
    case 'forwarded':
      return t('settings.mcpServers.approvals.outcome.allowed', 'Allowed')
    case 'approved':
      return t('settings.mcpServers.approvals.outcome.approved', 'You allowed it')
    case 'blocked':
      return t('settings.mcpServers.approvals.outcome.blocked', 'Blocked')
    case 'denied':
      return t('settings.mcpServers.approvals.outcome.denied', 'You said no')
    case 'held-for-approval':
      return t('settings.mcpServers.approvals.outcome.asked', 'Asked you')
  }
}

function EffectControl({
  value,
  label,
  onChange
}: {
  value: PolicyEffect
  label: string
  onChange: (effect: PolicyEffect) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsSegmentedControl<PolicyEffect>
      size="sm"
      value={value}
      ariaLabel={label}
      onChange={onChange}
      options={[
        { value: 'allow', label: t('settings.mcpServers.approvals.allow', 'Allow') },
        { value: 'ask', label: t('settings.mcpServers.approvals.ask', 'Ask me') },
        { value: 'deny', label: t('settings.mcpServers.approvals.block', 'Block') }
      ]}
    />
  )
}

function WaitingRow({
  item,
  busy,
  serverName,
  onAnswer
}: {
  item: WaitingApproval
  busy: boolean
  serverName: string
  onAnswer: (answer: ApprovalAnswer) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const now = useNow(60_000)
  return (
    <div data-settings-row="" className="space-y-2 py-3">
      <div className="space-y-0.5">
        <p className="text-sm">
          {t(
            'settings.mcpServers.approvals.wants',
            '{{agent}} wants to run {{action}} in {{app}}',
            {
              agent: agentName(item, t),
              action: item.action,
              app: serverName
            }
          )}
        </p>
        <p className="text-xs text-muted-foreground">
          {classWords(item.actionClass, t).label} ·{' '}
          {formatUiShortTimeAgo(Date.parse(item.createdAt), locale, now)}
        </p>
      </div>
      <pre
        tabIndex={0}
        aria-label={t('settings.mcpServers.approvals.sends', 'What it will send')}
        className="scrollbar-sleek max-h-40 overflow-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs break-words whitespace-pre-wrap select-text"
      >
        {item.argsPreview}
      </pre>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} onClick={() => onAnswer('once')}>
          {t('settings.mcpServers.approvals.once', 'Allow once')}
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onAnswer('hour')}>
          {t('settings.mcpServers.approvals.hour', 'Allow for an hour')}
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => onAnswer('always')}>
          {t('settings.mcpServers.approvals.always', 'Always allow')}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={() => onAnswer('deny')}>
          {t('settings.mcpServers.approvals.no', 'Don’t allow')}
        </Button>
      </div>
    </div>
  )
}

function ActivityRows({
  target,
  entries,
  serverName
}: {
  target: RuntimeClientTarget
  entries: readonly AgentActivityEntry[]
  serverName: (id: string) => string | undefined
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const now = useNow(60_000)
  const [check, setCheck] = useState<ActivityCheck | string | null>(null)
  const title = t('settings.mcpServers.approvals.activity', 'Recent activity')
  const verdict =
    check === null
      ? undefined
      : typeof check === 'string'
        ? check
        : check.ok
          ? t(
              'settings.mcpServers.approvals.intact',
              'All {{count}} entries check out. Nothing was edited or removed.',
              { count: check.entries }
            )
          : t(
              'settings.mcpServers.approvals.tampered',
              'The record was changed outside Ceruden, from entry {{entry}} on.',
              { entry: (check.brokenAt ?? 0) + 1 }
            )
  return (
    <SettingsGroup
      title={title}
      description={verdict ? <span role="status">{verdict}</span> : undefined}
      action={
        <Button
          variant="ghost"
          size="xs"
          onClick={() =>
            void checkAgentActivity(target).then(setCheck, (error: unknown) =>
              setCheck(botToolErrorMessage(error))
            )
          }
        >
          {t('settings.mcpServers.approvals.checkRecord', 'Check the record')}
        </Button>
      }
    >
      <SettingsGroupScrollRows rowCount={entries.length} label={title}>
        {entries.map((entry) => (
          <SettingsRow
            key={entry.hash}
            label={[entry.action, serverName(entry.integration)].filter(Boolean).join(' · ')}
            control={
              <span className="text-xs text-muted-foreground">
                {outcomeWords(entry, t)} · {formatUiShortTimeAgo(Date.parse(entry.ts), locale, now)}
              </span>
            }
          />
        ))}
      </SettingsGroupScrollRows>
    </SettingsGroup>
  )
}

/** Servers agents reach without Ceruden in between, so no rule here applies to them. */
function uncheckedServers(servers: readonly McpServerView[]): McpServerView[] {
  return servers.filter((server) =>
    server.transport === 'command' ? !server.sharedProcess : server.remote
  )
}

export function AgentApprovalsGroup({
  target,
  servers
}: {
  target: RuntimeClientTarget
  servers: readonly McpServerView[]
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const now = useNow(60_000)
  const { state, busy, reload, save, answer } = useAgentApprovals(target)
  if (state.status === 'loading' || state.status === 'unsupported') {
    return null
  }
  const title = t('settings.mcpServers.approvals.title', 'Approvals')
  if (state.status === 'error') {
    return (
      <SettingsGroup title={title}>
        <SettingsRow
          label={state.message}
          control={
            <Button variant="outline" size="sm" onClick={reload}>
              <RefreshCw />
              {t('settings.mcpServers.retry', 'Retry')}
            </Button>
          }
        />
      </SettingsGroup>
    )
  }

  const { policy, waiting, activity } = state
  const names = new Map(Object.entries(state.names).map(([id, name]) => [id, mcpServerTitle(name)]))
  for (const item of [...policy.rules, ...waiting]) {
    if (item.integration && item.integrationName) {
      names.set(item.integration, mcpServerTitle(item.integrationName))
    }
  }
  for (const server of servers) {
    names.set(server.id, mcpServerTitle(server.name))
  }
  const serverName = (id: string | undefined): string =>
    (id && names.get(id)) || t('settings.mcpServers.approvals.aServer', 'a server')
  const change = (next: Partial<AgentPolicy>): void => save({ ...policy, ...next })
  const ruleTitle = (rule: PolicyRule): string =>
    rule.action ??
    (rule.actionClass ? classWords(rule.actionClass, t).label : serverName(rule.integration))
  const ruleLine = (rule: PolicyRule): string => {
    const words = {
      agent: rule.agentId
        ? agentName(rule, t)
        : t('settings.mcpServers.approvals.everyone', 'Every agent'),
      app: serverName(rule.integration)
    }
    return rule.expiresAt === undefined
      ? t('settings.mcpServers.approvals.ruleLine', '{{agent}} in {{app}}', words)
      : t('settings.mcpServers.approvals.ruleUntil', '{{agent}} in {{app}}, until {{time}}', {
          ...words,
          time: new Intl.DateTimeFormat(locale, { timeStyle: 'short' }).format(rule.expiresAt)
        })
  }
  const rules = policy.rules.filter((rule) => rule.expiresAt === undefined || rule.expiresAt > now)
  const unchecked = uncheckedServers(servers)
  const waitingTitle = t('settings.mcpServers.approvals.waiting', 'Waiting for you')
  const rulesTitle = t('settings.mcpServers.approvals.rules', 'Your saved answers')

  return (
    <>
      {waiting.length > 0 ? (
        <SettingsGroup title={waitingTitle}>
          {waiting.map((item) => (
            <WaitingRow
              key={item.id}
              item={item}
              busy={busy}
              serverName={serverName(item.integration)}
              onAnswer={(value) => answer(item.id, value)}
            />
          ))}
        </SettingsGroup>
      ) : null}
      <SettingsGroup title={title}>
        <SettingsSwitchRow
          label={t('settings.mcpServers.approvals.switch', 'Check with me first')}
          description={t(
            'settings.mcpServers.approvals.switchLine',
            'Ceruden holds an agent’s call to a server until you answer, and keeps a record of each one.'
          )}
          checked={policy.enabled}
          disabled={busy}
          onChange={(enabled) => change({ enabled })}
        />
        {policy.enabled
          ? ACTION_CLASSES.map((kind) => {
              const { label, line } = classWords(kind, t)
              return (
                <SettingsRow
                  key={kind}
                  label={label}
                  description={line}
                  control={
                    <EffectControl
                      label={label}
                      value={policy.defaults[kind]}
                      onChange={(effect) =>
                        change({ defaults: { ...policy.defaults, [kind]: effect } })
                      }
                    />
                  }
                />
              )
            })
          : null}
        {policy.enabled && unchecked.length > 0 ? (
          <div data-settings-row="" className="py-3 text-xs text-muted-foreground">
            {t(
              'settings.mcpServers.approvals.unchecked',
              'Not covered: {{servers}}. Agents connect to these directly, so Ceruden can’t hold their calls. For a command server, turn on “Share one process across agents”.',
              { servers: unchecked.map((server) => mcpServerTitle(server.name)).join(', ') }
            )}
          </div>
        ) : null}
      </SettingsGroup>
      {policy.enabled && rules.length > 0 ? (
        <SettingsGroup title={rulesTitle}>
          <SettingsGroupScrollRows preserveRowState rowCount={rules.length} label={rulesTitle}>
            {rules.map((rule) => (
              <SettingsRow
                key={rule.id}
                label={ruleTitle(rule)}
                description={ruleLine(rule)}
                control={
                  <div className="flex items-center gap-2">
                    <EffectControl
                      label={ruleTitle(rule)}
                      value={rule.effect}
                      onChange={(effect) =>
                        change({
                          rules: policy.rules.map((r) => (r.id === rule.id ? { ...r, effect } : r))
                        })
                      }
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        change({ rules: policy.rules.filter((r) => r.id !== rule.id) })
                      }
                    >
                      {t('settings.mcpServers.approvals.remove', 'Remove')}
                    </Button>
                  </div>
                }
              />
            ))}
          </SettingsGroupScrollRows>
        </SettingsGroup>
      ) : null}
      {activity.length > 0 ? (
        <ActivityRows target={target} entries={activity} serverName={(id) => names.get(id)} />
      ) : null}
    </>
  )
}
