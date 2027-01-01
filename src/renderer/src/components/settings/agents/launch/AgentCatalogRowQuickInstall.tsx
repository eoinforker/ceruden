import { Suspense } from 'react'
import { ExternalLink, MoreHorizontal, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { useTranslate } from '@/i18n/use-translate'
import type { AgentDetectionTarget } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import { useManagedRuntimeInstall } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { useRuntimeHostStatusViewSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'
import { agentSessionInstallCommand } from '../../../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { lastVerifiedRuntimeStatus } from '../../../../../../shared/remote-runtime/host-status/runtime-host-status'
import { relayedWslHostPlatform } from '../../../../../../shared/remote-runtime/relay/relayed-wsl-host-id'
import { Button } from '../../../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '../../../ui/dropdown-menu'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'agent-catalog-row-inline-install-terminal' }
)

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }

export type AgentCatalogRowQuickInstall = {
  target: RuntimeClientTarget | null
  hostPlatform: string | null
  onRefresh: () => void
}

export function useAgentCatalogQuickInstallConfig(
  detectionTarget: AgentDetectionTarget,
  onRefresh: () => void
): AgentCatalogRowQuickInstall {
  const environmentId = detectionTarget.kind === 'runtime' ? detectionTarget.environmentId : null
  const hostPlatform = useRuntimeHostStatusViewSelector(environmentId, (entry) =>
    environmentId
      ? (lastVerifiedRuntimeStatus(entry)?.hostPlatform ?? relayedWslHostPlatform(environmentId))
      : detectionTarget.kind === 'local'
        ? getRendererAppPlatform()
        : null
  )
  const target: RuntimeClientTarget | null =
    detectionTarget.kind === 'ssh'
      ? null
      : detectionTarget.kind === 'runtime'
        ? { kind: 'environment', environmentId: detectionTarget.environmentId }
        : { kind: 'local' }
  return { target, hostPlatform, onRefresh }
}

export function useAgentCatalogRowQuickInstall(
  agentId: TuiAgent,
  isDetected: boolean,
  quickInstall?: AgentCatalogRowQuickInstall
) {
  const runtimeAvailable = typeof window !== 'undefined' && Boolean(window.api?.runtime)
  const managedInstall = useManagedRuntimeInstall(
    quickInstall?.target ?? LOCAL_TARGET,
    agentId,
    !isDetected && Boolean(quickInstall?.target) && runtimeAvailable
  )
  const installCommand =
    !isDetected && quickInstall
      ? agentSessionInstallCommand(agentId, quickInstall.hostPlatform)
      : null
  const hasManaged = !isDetected && managedInstall.kind === 'active'
  return {
    managedInstall,
    installCommand,
    hasManaged,
    hasDirectInstall: hasManaged || Boolean(installCommand)
  }
}

export function AgentCatalogRowQuickInstallAction({
  label,
  quickInstall,
  state,
  terminalOpen,
  onToggleTerminal
}: {
  label: string
  quickInstall?: AgentCatalogRowQuickInstall
  state: ReturnType<typeof useAgentCatalogRowQuickInstall>
  terminalOpen: boolean
  onToggleTerminal: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (state.hasManaged && state.managedInstall.kind === 'active') {
    const { managedInstall } = state
    return (
      <ManagedRuntimeInstallRow
        observation={managedInstall}
        agentLabel={label}
        menu={false}
        buttonSize="xs"
      >
        {(line, actions) => (
          <div className="flex items-center gap-2">
            {managedInstall.snapshot.kind === 'known' &&
            managedInstall.snapshot.state.operation &&
            managedInstall.snapshot.state.operation.phase !== 'succeeded' ? (
              <div className="max-w-44">{line}</div>
            ) : null}
            {actions}
          </div>
        )}
      </ManagedRuntimeInstallRow>
    )
  }
  if (!state.installCommand || !quickInstall) {
    return null
  }
  const command = state.installCommand
  return (
    <Button
      type="button"
      variant={terminalOpen ? 'secondary' : 'outline'}
      size="xs"
      onClick={() => {
        if (quickInstall.target?.kind === 'local') {
          onToggleTerminal()
          return
        }
        void window.api.ui
          .writeClipboardText(command)
          .then(() => {
            toast.info(
              t(
                'settings.agents.installCommandCopied',
                'Copied {{agent}} install command. Run it on this host, then click Refresh.',
                { agent: label }
              )
            )
          })
          .catch(() => undefined)
      }}
    >
      <Terminal className="size-3" />
      {terminalOpen
        ? t('settings.agents.hideInstaller', 'Hide installer')
        : t('components.managed-runtime.installShort', 'Install')}
    </Button>
  )
}

export function AgentCatalogRowOverflowMenu({
  label,
  homepageUrl,
  showDocsLabel
}: {
  label: string
  homepageUrl: string
  showDocsLabel: boolean
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t('settings.agents.agentActions', '{{agent}} actions', { agent: label })}
          className="size-7 text-muted-foreground hover:text-foreground"
        >
          <MoreHorizontal className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem asChild>
          <a
            href={homepageUrl}
            target="_blank"
            onClick={openAppHttpLinkFromAnchor}
            rel="noopener noreferrer"
          >
            {showDocsLabel
              ? t('auto.components.settings.AgentsPane.fe4d630c94', 'Docs')
              : t('auto.components.settings.AgentsPane.f95b5c79b8', 'Install')}
            <ExternalLink className="ml-auto size-3" />
          </a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AgentCatalogRowQuickInstallTerminal({
  agentId,
  label,
  installCommand,
  onRefresh
}: {
  agentId: TuiAgent
  label: string
  installCommand: string
  onRefresh: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mt-3 @sm/agent-row:pl-10">
      <Suspense
        fallback={
          <p className="text-xs text-muted-foreground">
            {t('settings.agents.loadingInstaller', 'Starting installer terminal...')}
          </p>
        }
      >
        <OnboardingInlineCommandTerminal
          command={installCommand}
          title={t('agentPicker.installAgent', 'Install {{agent}}', { agent: label })}
          ariaLabel={t('settings.agents.installTerminalLabel', 'Install {{agent}} terminal', {
            agent: label
          })}
          description={t(
            'settings.agents.installTerminalInstructions',
            'Press Enter to install {{agent}}. Ceruden will detect it automatically when installation finishes.',
            { agent: label }
          )}
          autoScrollIntoView={false}
          terminalTopMarginPx={4}
          terminalHeightPx={220}
          worktreeId={`agent-catalog-install-${agentId}`}
          onCommandFinished={onRefresh}
        />
      </Suspense>
    </div>
  )
}
