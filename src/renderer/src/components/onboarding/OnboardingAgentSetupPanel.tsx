import { Suspense, useEffect, useRef, useState } from 'react'
import { Check, Download, ExternalLink, RefreshCw, Settings, Terminal, X } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { getCatalogPlatform } from '@/lib/agent-catalog/agent-catalog-platform'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  cancelManagedRuntimeInstall,
  installManagedRuntime
} from '@/runtime/hosts/installation/managed-runtime-install-status'
import {
  useManagedRuntimeInstall,
  type ManagedRuntimeInstallObservation
} from '@/runtime/hosts/installation/use-managed-runtime-install'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { agentSessionInstallCommand } from '../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import {
  ONBOARDING_SETUP_AGENTS,
  setupAgentLabel,
  type OnboardingAgentEntry
} from './onboarding-agent-setup-catalog'
import type { FreeStarterController } from './use-free-starter-setup'

const OnboardingInlineCommandTerminal = lazy(() =>
  import('./OnboardingInlineCommandTerminal').then((module) => ({
    default: module.OnboardingInlineCommandTerminal
  }))
)

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

function canRunInlineSetupTerminal(): boolean {
  return (
    typeof window !== 'undefined' && typeof window.api?.app?.getFloatingTerminalCwd === 'function'
  )
}

type AgentSetupButtonProps = {
  entry: OnboardingAgentEntry
  installed: boolean
  selected: boolean
  onSelect: (agent: TuiAgent) => void
  onInstalled: (agent: TuiAgent) => void
  onOpenTerminal: (agent: TuiAgent, label: string, command: string) => void
}

function ManagedAgentSetupButton(props: AgentSetupButtonProps): React.JSX.Element {
  const observation = useManagedRuntimeInstall(
    LOCAL_TARGET,
    props.entry.id,
    props.entry.supportsManagedRuntime && !props.installed
  )
  return <AgentSetupActionButton {...props} observation={observation} />
}

function AgentSetupActionButton({
  entry,
  installed,
  selected,
  observation,
  onSelect,
  onInstalled,
  onOpenTerminal
}: AgentSetupButtonProps & { observation: ManagedRuntimeInstallObservation }): React.JSX.Element {
  const t = useTranslate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const notifiedOperationRef = useRef<string | null>(null)
  const label = setupAgentLabel(entry.id, t)

  const state =
    observation.kind === 'active' && observation.snapshot.kind === 'known'
      ? observation.snapshot.state
      : null
  const operation = state?.operation ?? null
  const inFlight =
    operation !== null &&
    (operation.phase === 'downloading' ||
      operation.phase === 'extracting' ||
      operation.phase === 'verifying')

  useEffect(() => {
    if (operation?.phase === 'succeeded' && notifiedOperationRef.current !== operation.id) {
      notifiedOperationRef.current = operation.id
      onInstalled(entry.id)
    }
  }, [entry.id, onInstalled, operation])

  if (installed || state?.source === 'managed' || state?.source === 'external') {
    return (
      <Button
        size="sm"
        variant={selected ? 'secondary' : 'outline'}
        className="justify-start"
        onClick={() => onSelect(entry.id)}
      >
        <AgentIcon agent={entry.id} size={14} />
        <span className="truncate">{label}</span>
        <Check className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </Button>
    )
  }

  if (observation.kind === 'active' && state?.available) {
    if (inFlight && operation) {
      const percent =
        operation.totalBytes && operation.totalBytes > 0
          ? Math.min(100, Math.round((operation.downloadedBytes / operation.totalBytes) * 100))
          : null
      return (
        <div className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs">
          <LoadingSpinner className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-card-foreground">
            {percent !== null
              ? t(
                  'components.onboarding.helper.installingPercent',
                  'Installing {{agent}} ({{percent}}%)',
                  {
                    agent: label,
                    percent
                  }
                )
              : t('components.onboarding.helper.installingAgent', 'Installing {{agent}}…', {
                  agent: label
                })}
          </span>
          <button
            type="button"
            disabled={pending}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={t(
              'components.onboarding.helper.cancelInstall',
              'Cancel {{agent}} install',
              {
                agent: label
              }
            )}
            onClick={() => {
              setPending(true)
              void cancelManagedRuntimeInstall(observation.subject, operation.id).finally(() =>
                setPending(false)
              )
            }}
          >
            <X className="size-3.5" />
          </button>
        </div>
      )
    }
    const failedMessage = error ?? (operation?.phase === 'failed' ? operation.error : null)
    return (
      <div className="flex flex-col gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          className="justify-start"
          onClick={() => {
            setPending(true)
            setError(null)
            void installManagedRuntime(observation.subject)
              .catch((cause: unknown) => {
                setError(cause instanceof Error ? cause.message : String(cause))
              })
              .finally(() => setPending(false))
          }}
        >
          {pending ? (
            <LoadingSpinner className="size-3.5" />
          ) : (
            <AgentIcon agent={entry.id} size={14} />
          )}
          <span className="truncate">
            {t('components.onboarding.helper.installAgent', 'Install {{agent}}', { agent: label })}
          </span>
          <Download className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
        </Button>
        {failedMessage ? (
          <p role="alert" className="text-xs text-destructive">
            {failedMessage}
          </p>
        ) : null}
      </div>
    )
  }

  const installCommand = canRunInlineSetupTerminal()
    ? agentSessionInstallCommand(entry.id, getCatalogPlatform())
    : null
  if (installCommand) {
    return (
      <Button
        size="sm"
        variant="outline"
        className="justify-start"
        onClick={() => onOpenTerminal(entry.id, label, installCommand)}
      >
        <AgentIcon agent={entry.id} size={14} />
        <span className="truncate">
          {t('components.onboarding.helper.installAgent', 'Install {{agent}}', { agent: label })}
        </span>
        <Terminal className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </Button>
    )
  }

  return (
    <Button
      size="sm"
      variant="outline"
      className="justify-start"
      onClick={() => void openAppHttpLink(entry.docsUrl, { destination: 'system' })}
    >
      <AgentIcon agent={entry.id} size={14} />
      <span className="truncate">
        {t('components.onboarding.helper.installAgent', 'Install {{agent}}', { agent: label })}
      </span>
      <ExternalLink className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
    </Button>
  )
}

export function OnboardingAgentSetupPanel({
  activeAgent,
  detectedAgents,
  freeStarter,
  onSelectAgent,
  onCheckAgain,
  onOpenAccountsSettings,
  compact = false,
  hideFreeStarter = false,
  hideLead = false
}: {
  activeAgent: TuiAgent | null
  detectedAgents: readonly TuiAgent[]
  freeStarter?: FreeStarterController
  onSelectAgent: (agent: TuiAgent) => void
  onCheckAgain: () => void
  onOpenAccountsSettings?: () => void
  /** Compact header when opened via "Add another agent" alongside an existing agent. */
  compact?: boolean
  /** Suppresses the inline free starter button when the caller renders it as a dedicated card. */
  hideFreeStarter?: boolean
  /** Suppresses the top lead copy when embedded inside an already-titled card. */
  hideLead?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [terminalInstall, setTerminalInstall] = useState<{
    agent: TuiAgent
    label: string
    command: string
  } | null>(null)
  const hasFreeStarter = Boolean(freeStarter && !hideFreeStarter)
  const settingUpFree = hasFreeStarter && freeStarter?.status === 'setting_up'
  const showFreeStarter = hasFreeStarter && (!compact || !detectedAgents.includes('opencode'))

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/40 px-3.5 py-3">
      {settingUpFree ? (
        <div role="status" className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-medium text-card-foreground">
            <LoadingSpinner className="size-4" />
            {t(
              'components.onboarding.helper.freeStarterSettingUp',
              'Setting up your free AI agent (no account needed)…'
            )}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              'components.onboarding.helper.freeStarterProgressHint',
              'Downloading once (about 15 to 30 seconds). No account or API key required.'
            )}
          </p>
        </div>
      ) : (
        <>
          {hideLead ? null : !compact ? (
            <div className="space-y-1">
              <p className="text-sm font-medium text-card-foreground">
                {hasFreeStarter
                  ? t(
                      'components.onboarding.helper.freeStarterLead',
                      'Start free right now, no account or API key needed.'
                    )
                  : t(
                      'components.onboarding.helper.installAgentLead',
                      'Install or connect a coding agent to get started.'
                    )}
              </p>
              <p className="text-xs text-muted-foreground">
                {hasFreeStarter
                  ? t(
                      'components.onboarding.helper.noAgent',
                      'Use our 1-click free agent, or install one you already use below.'
                    )
                  : t(
                      'components.onboarding.helper.installAgentDetail',
                      'Install an agent below, then click Check again.'
                    )}
              </p>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t(
                'components.onboarding.helper.addAnotherDetail',
                'Install another agent on this computer, then click Check again.'
              )}
            </p>
          )}
          {!hideFreeStarter && freeStarter?.error ? (
            <p role="alert" className="text-xs text-destructive">
              {freeStarter.error}
            </p>
          ) : null}
          {showFreeStarter && freeStarter ? (
            <div>
              <Button size="sm" onClick={freeStarter.start}>
                {freeStarter.status === 'error'
                  ? t('components.onboarding.helper.freeStarterRetry', 'Try again')
                  : t('components.onboarding.helper.startFreeNoAccount', 'Start free (no account)')}
              </Button>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {ONBOARDING_SETUP_AGENTS.map((entry) => (
              <ManagedAgentSetupButton
                key={entry.id}
                entry={entry}
                installed={detectedAgents.includes(entry.id)}
                selected={activeAgent === entry.id}
                onSelect={onSelectAgent}
                onInstalled={(agentId) => {
                  onCheckAgain()
                  onSelectAgent(agentId)
                }}
                onOpenTerminal={(agent, label, command) =>
                  setTerminalInstall({ agent, label, command })
                }
              />
            ))}
          </div>
          {terminalInstall ? (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {t(
                    'components.onboarding.helper.runningInstaller',
                    'Installing {{agent}} in terminal',
                    {
                      agent: terminalInstall.label
                    }
                  )}
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setTerminalInstall(null)
                    onCheckAgain()
                  }}
                >
                  {t('components.onboarding.helper.closeInstaller', 'Close')}
                </Button>
              </div>
              <Suspense fallback={null}>
                <OnboardingInlineCommandTerminal
                  command={terminalInstall.command}
                  title={t('components.onboarding.helper.installAgent', 'Install {{agent}}', {
                    agent: terminalInstall.label
                  })}
                  ariaLabel={t('components.onboarding.helper.installAgent', 'Install {{agent}}', {
                    agent: terminalInstall.label
                  })}
                  terminalHeightPx={200}
                  terminalTopMarginPx={8}
                  onCommandFinished={() => onCheckAgain()}
                />
              </Suspense>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <Button size="sm" variant="ghost" onClick={onCheckAgain}>
              <RefreshCw className="size-3.5" />
              {t('components.onboarding.helper.checkAgain', 'Check again')}
            </Button>
            {onOpenAccountsSettings ? (
              <Button size="sm" variant="ghost" onClick={onOpenAccountsSettings}>
                <Settings className="size-3.5" />
                {t('components.onboarding.helper.openAccounts', 'Accounts in Settings')}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </div>
  )
}
