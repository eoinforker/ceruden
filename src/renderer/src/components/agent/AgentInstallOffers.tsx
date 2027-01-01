import type { JSX, ReactNode } from 'react'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { AgentSettingsMenuItem } from '@/components/agent/AgentSettingsMenuItem'
import { OpenAgentSettingsMenuItem } from '@/components/agent/launch-menu/OpenAgentSettingsMenuItem'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { useHostAgentMenuSettings } from '@/runtime/agent-launch-settings/use-host-agent-launch-preferences'
import {
  useManagedRuntimeInstall,
  type ManagedRuntimeInstallObservation
} from '@/runtime/hosts/installation/use-managed-runtime-install'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { appStoreActions } from '@/store/actions'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import { useRuntimeHostStatusViewSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { AgentPickerEntry } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import {
  agentInstallOfferCandidates,
  type AgentInstallOfferAgent
} from '../../../../shared/agent-launch/picker/agent-launch-picker-listing'
import type { NewTabAgentMenuRow } from '../../../../shared/agent-launch/picker/agent-launch-picker-rows'
import { agentSessionInstallCommand } from '../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { toRuntimeExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { lastVerifiedRuntimeStatus } from '../../../../shared/remote-runtime/host-status/runtime-host-status'
import { relayedWslHostPlatform } from '../../../../shared/remote-runtime/relay/relayed-wsl-host-id'
import type { AgentPickerMenuLaunch } from './AgentLaunchPickerMenuRow'
import type { AgentPickerChoice } from './agent-picker-search-rows'
import type { NewTabAgentMenuModel } from './launch-menu/new-tab-agent-menu-model'
import { launchAgentInstallTerminal } from './launch-agent-install-terminal'

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

function isOfferAgent(agent: TuiAgent): agent is AgentInstallOfferAgent {
  return (
    agent === 'claude' ||
    agent === 'codex' ||
    agent === 'opencode' ||
    agent === 'gemini' ||
    agent === 'antigravity' ||
    agent === 'grok'
  )
}

/** Zero-installed fallback shared by + menus, bot + menus, and launch pickers: offers primary
 *  agents with host-aware one-click Install, omitting any disabled or non-installable agent. */
export function AgentInstallOffers({
  model,
  entries,
  hostTarget: suppliedHostTarget,
  disabledAgents: suppliedDisabledAgents,
  disabled,
  runLaunch,
  leading,
  leadingChoices,
  onOpenAgentSettings,
  hideAgentSettings = false,
  variant = 'launch'
}: {
  model?: NewTabAgentMenuModel
  entries?: readonly AgentPickerEntry[]
  hostTarget?: RuntimeClientTarget | null
  disabledAgents?: Iterable<unknown> | null
  disabled?: boolean
  runLaunch?: AgentPickerMenuLaunch
  leading?: ReactNode
  leadingChoices?: readonly AgentPickerChoice[]
  onOpenAgentSettings?: () => void
  hideAgentSettings?: boolean
  variant?: 'launch' | 'create'
}): JSX.Element {
  const t = useTranslate()
  const desktopSettings = useAppStateValue((s) => s.settings)
  const settledContext = model?.state === 'settled' ? model.pickerContext : undefined
  const executionHostId =
    model?.state === 'settled'
      ? (settledContext?.executionHostId ?? model.rows[0]?.executionHostId)
      : entries?.[0]?.rows[0]?.executionHostId
  const hostTarget =
    suppliedHostTarget !== undefined
      ? suppliedHostTarget
      : executionHostId
        ? structuredAgentSessionTargetForHost(executionHostId)
        : LOCAL_TARGET
  const targetEnvironmentId = hostTarget?.kind === 'environment' ? hostTarget.environmentId : null
  const hostPlatform = useRuntimeHostStatusViewSelector(targetEnvironmentId, (entry) =>
    targetEnvironmentId
      ? (lastVerifiedRuntimeStatus(entry)?.hostPlatform ??
        relayedWslHostPlatform(targetEnvironmentId))
      : hostTarget?.kind === 'local'
        ? getRendererAppPlatform()
        : null
  )
  const runtimeOwner =
    hostTarget?.kind === 'environment'
      ? {
          executionHostId: toRuntimeExecutionHostId(hostTarget.environmentId),
          pairingRevision: settledContext?.pairingRevision,
          runtimeId: settledContext?.runtimeId,
          contact: ''
        }
      : null
  const observeHostPrefs = suppliedDisabledAgents === undefined && runtimeOwner !== null
  const { settings: hostSettings } = useHostAgentMenuSettings(
    runtimeOwner,
    desktopSettings,
    observeHostPrefs,
    observeHostPrefs
  )
  const effectiveDisabled =
    suppliedDisabledAgents !== undefined
      ? suppliedDisabledAgents
      : hostTarget?.kind === 'local'
        ? desktopSettings?.disabledTuiAgents
        : hostTarget?.kind === 'environment'
          ? hostSettings?.disabledTuiAgents
          : undefined
  const candidates = agentInstallOfferCandidates(effectiveDisabled)
  const target = hostTarget ?? LOCAL_TARGET
  const observations: Record<AgentInstallOfferAgent, ManagedRuntimeInstallObservation> = {
    claude: useManagedRuntimeInstall(
      target,
      'claude',
      hostTarget !== null && candidates.includes('claude')
    ),
    codex: useManagedRuntimeInstall(
      target,
      'codex',
      hostTarget !== null && candidates.includes('codex')
    ),
    opencode: useManagedRuntimeInstall(
      target,
      'opencode',
      hostTarget !== null && candidates.includes('opencode')
    ),
    gemini: useManagedRuntimeInstall(
      target,
      'gemini',
      hostTarget !== null && candidates.includes('gemini')
    ),
    antigravity: useManagedRuntimeInstall(
      target,
      'antigravity',
      hostTarget !== null && candidates.includes('antigravity')
    ),
    grok: useManagedRuntimeInstall(
      target,
      'grok',
      hostTarget !== null && candidates.includes('grok')
    )
  }
  const setupRowFor = (agent: TuiAgent): NewTabAgentMenuRow | undefined =>
    (model?.state === 'settled'
      ? model.rows.find((row) => row.agent === agent && row.kind === 'chat' && row.setup)
      : undefined) ??
    entries
      ?.find((entry) => entry.agent === agent)
      ?.rows.find((row) => row.kind === 'chat' && row.setup)

  const offers = candidates
    .map((agent) => {
      const label = getAgentLabel(agent)
      const obs = hostTarget !== null && isOfferAgent(agent) ? observations[agent] : null
      if (obs?.kind === 'active') {
        return (
          <ManagedRuntimeInstallRow key={agent} observation={obs} agentLabel={label} menu={false}>
            {(line, actions) => (
              <DropdownMenuItem
                variant={variant}
                disabled={disabled}
                onSelect={(event) => {
                  event.preventDefault()
                  if (disabled || !(event.currentTarget instanceof HTMLElement)) {
                    return
                  }
                  event.currentTarget
                    .querySelector<HTMLButtonElement>('button:not(:disabled)')
                    ?.click()
                }}
              >
                <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="mt-0.5 shrink-0">
                      <AgentIcon agent={agent} size={14} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm leading-tight">{label}</div>
                      <div
                        className="mt-0.5"
                        onClick={(event) => {
                          if (event.target instanceof Element && event.target.closest('button')) {
                            event.stopPropagation()
                          }
                        }}
                      >
                        {line}
                      </div>
                    </div>
                  </div>
                  {actions ? (
                    <div
                      className="flex shrink-0 items-center"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {actions}
                    </div>
                  ) : null}
                </div>
              </DropdownMenuItem>
            )}
          </ManagedRuntimeInstallRow>
        )
      }
      const setupRow = runLaunch ? setupRowFor(agent) : undefined
      if (setupRow && runLaunch) {
        const installCommand =
          hostTarget !== null ? agentSessionInstallCommand(agent, hostPlatform) : null
        const startCliInstall = (): void => {
          if (disabled) {
            return
          }
          if (hostTarget !== null && installCommand) {
            void launchAgentInstallTerminal({
              hostTarget,
              installCommand,
              t,
              autoRecheckOnFinish: true
            })
            return
          }
          if (onOpenAgentSettings) {
            onOpenAgentSettings()
            return
          }
          appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
          appStoreActions.openSettingsPage()
        }
        return (
          <DropdownMenuItem
            key={agent}
            variant={variant}
            disabled={disabled}
            onSelect={startCliInstall}
          >
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <span className="mt-0.5 shrink-0">
                  <AgentIcon agent={agent} size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm leading-tight">{label}</div>
                  <div className="mt-0.5 min-h-4 text-xs text-muted-foreground">
                    {t('components.managed-runtime.notInstalled', 'Not installed.')}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center">
                <Button type="button" size="xs" tabIndex={-1} disabled={disabled}>
                  {t('components.managed-runtime.installShort', 'Install')}
                </Button>
              </div>
            </div>
          </DropdownMenuItem>
        )
      }
      return null
    })
    .filter((node): node is JSX.Element => node !== null)

  const hasLeading = Boolean(leading) || Boolean(leadingChoices?.length)
  return (
    <>
      {leading}
      {leadingChoices?.map((choice) => (
        <DropdownMenuItem
          key={choice.id}
          variant={variant}
          disabled={disabled}
          onSelect={choice.onSelect}
        >
          {choice.icon}
          <span className="min-w-0 flex-1 truncate">{choice.label}</span>
        </DropdownMenuItem>
      ))}
      {hasLeading ? <DropdownMenuSeparator /> : null}
      {offers.length > 0 ? (
        offers
      ) : (
        <DropdownMenuItem variant={variant} disabled>
          <span className="font-normal text-muted-foreground">
            {t('auto.components.tab.bar.QuickLaunchButton.e518f544b1', 'No agents detected')}
          </span>
        </DropdownMenuItem>
      )}
      {!hideAgentSettings ? (
        <>
          <DropdownMenuSeparator />
          {onOpenAgentSettings ? (
            <AgentSettingsMenuItem variant={variant} onSelect={onOpenAgentSettings} />
          ) : (
            <OpenAgentSettingsMenuItem variant={variant} />
          )}
        </>
      ) : null}
    </>
  )
}
