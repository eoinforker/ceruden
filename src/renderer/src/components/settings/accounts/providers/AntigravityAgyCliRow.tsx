import { Suspense, useEffect, useState } from 'react'
import { ExternalLink, Loader2, RefreshCw, Terminal } from 'lucide-react'
import { toast } from 'sonner'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import type { AgentDetectionTarget } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { useAgentCliUpdate } from '@/components/agent-cli-update/use-agent-cli-update'
import { AgentCliUpdateButton } from '@/components/agent-cli-update/AgentCliUpdateButton'
import { agentSessionInstallCommand } from '../../../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { sentenceSeparatorAfter } from '../../../../../../shared/text/sentence-joining'
import { Button } from '../../../ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../../ui/tooltip'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'antigravity-agy-cli-install-terminal' }
)

export const AGY_INSTALL_DOCS_URL = 'https://antigravity.google/docs/getting-started?tab=cli'

/** agy on this host: 1-click installer when it's missing, its Update when a newer agy is out.
 *  Renders nothing while agy is found and current. */
export function AntigravityAgyCliRow({
  owner,
  installed,
  checking,
  onCheckAgain,
  ownerPlatform,
  installOpen: controlledInstallOpen,
  onInstallOpenChange
}: {
  owner: RuntimeClientTarget
  /** Whether the host's agent list has agy; null until it is read. */
  installed: boolean | null
  checking: boolean
  onCheckAgain: () => void
  ownerPlatform?: string | null
  installOpen?: boolean
  onInstallOpenChange?: (open: boolean) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [uncontrolledInstallOpen, setUncontrolledInstallOpen] = useState(false)
  const installOpen = controlledInstallOpen ?? uncontrolledInstallOpen
  const setInstallOpen = (next: boolean): void => {
    setUncontrolledInstallOpen(next)
    onInstallOpenChange?.(next)
  }
  const notInstalled = t('accounts.antigravity.agyNotInstalled', 'Not installed on this host.')
  const { update } = useAgentCliUpdate(owner, 'antigravity')
  const checkAgentCliUpdates = appStoreActions.checkAgentCliUpdates
  const environmentId = owner.kind === 'environment' ? owner.environmentId : null
  const hostPlatform = ownerPlatform ?? (owner.kind === 'local' ? getRendererAppPlatform() : null)
  const installCommand = agentSessionInstallCommand('antigravity', hostPlatform)

  // Opening Settings on a host counts as using it; the host answers from its cache.
  useEffect(() => {
    if (installed) {
      void checkAgentCliUpdates(
        environmentId ? { kind: 'environment', environmentId } : { kind: 'local' }
      )
    }
  }, [checkAgentCliUpdates, environmentId, installed])

  const detectionTarget: AgentDetectionTarget = environmentId
    ? { kind: 'runtime', environmentId }
    : { kind: 'local' }

  const recheckWithInventory = (): void => {
    const store = useAppStore.getState()
    if (environmentId) {
      void store.refreshRuntimeDetectedAgents(environmentId, null, { userInitiated: true })
    } else {
      void store.refreshDetectedAgents(undefined, { wakeWslDistro: true, userInitiated: true })
    }
    onCheckAgain()
  }

  const handleInstallClick = (): void => {
    if (!installCommand) {
      return
    }
    if (owner.kind === 'local') {
      setInstallOpen(!installOpen)
      return
    }
    void window.api.ui
      .writeClipboardText(installCommand)
      .then(() => {
        toast.info(
          t(
            'accounts.antigravity.agyInstallCommandCopied',
            'Copied agy install command. Run it on this host, then click Check again.'
          )
        )
      })
      .catch(() => undefined)
  }

  if (installed === null || (installed && !update?.runnable)) {
    return null
  }
  return (
    <div data-settings-row="" className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{t('accounts.antigravity.agyCli', 'agy CLI')}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {update ? (
              t(
                'accounts.antigravity.agyUpdateAvailable',
                'v{{installed}} · v{{latest}} available',
                {
                  installed: update.installedVersion,
                  latest: update.latestVersion
                }
              )
            ) : (
              <>
                {notInstalled}
                {sentenceSeparatorAfter(notInstalled)}
                <a
                  className="inline-flex items-center gap-1 text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  href={AGY_INSTALL_DOCS_URL}
                  target="_blank"
                  onClick={openAppHttpLinkFromAnchor}
                  rel="noopener noreferrer"
                >
                  {t('auto.components.settings.AgentsPane.fe4d630c94', 'Docs')}
                  <ExternalLink className="size-2.5" />
                </a>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {update ? (
            <AgentCliUpdateButton detectionTarget={detectionTarget} agent="antigravity" />
          ) : (
            <>
              {installCommand ? (
                <Button
                  type="button"
                  size="xs"
                  variant={installOpen ? 'secondary' : 'default'}
                  onClick={handleInstallClick}
                >
                  <Terminal className="size-3" />
                  {installOpen
                    ? t('accounts.antigravity.closeInstallTerminal', 'Hide installer')
                    : t('accounts.antigravity.installAgyCli', 'Install agy CLI')}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={checking}
                onClick={recheckWithInventory}
              >
                {checking ? <Loader2 className="animate-spin" /> : null}
                {t('components.native-chat.install.cliRecheck', 'Check again')}
              </Button>
            </>
          )}
        </div>
      </div>
      {!update && installOpen && owner.kind === 'local' && installCommand ? (
        <Suspense
          fallback={
            <p className="text-xs text-muted-foreground">
              {t('accounts.antigravity.loadingInstaller', 'Starting installer terminal...')}
            </p>
          }
        >
          <OnboardingInlineCommandTerminal
            command={installCommand}
            title={t('accounts.antigravity.installAgyCli', 'Install agy CLI')}
            ariaLabel={t(
              'accounts.antigravity.installAgyTerminalLabel',
              'Install agy CLI terminal'
            )}
            description={t(
              'accounts.antigravity.installAgyInstructions',
              'Press Enter to install the agy CLI. Ceruden will detect it automatically when installation finishes.'
            )}
            autoScrollIntoView={false}
            terminalTopMarginPx={4}
            terminalHeightPx={220}
            worktreeId="antigravity-agy-install-terminal"
            onCommandFinished={() => recheckWithInventory()}
          />
        </Suspense>
      ) : null}
    </div>
  )
}

export function AntigravitySignedOutDetail({
  agyNotInstalled
}: {
  agyNotInstalled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  if (agyNotInstalled) {
    return (
      <span>
        {t('accounts.antigravity.installFirstHint', 'Install the agy CLI to sign in with Google.')}
      </span>
    )
  }
  return (
    <span>
      {t('accounts.antigravity.runAgy', 'Run agy on this host to sign in')}
      {' · '}
      <a
        className="text-foreground underline underline-offset-2"
        href="https://antigravity.google/docs/cli/install/"
        target="_blank"
        onClick={openAppHttpLinkFromAnchor}
        rel="noopener noreferrer"
      >
        {t('accounts.antigravity.signInHelp', 'Sign-in help')}
      </a>
    </span>
  )
}

export function AntigravitySignedOutActions(): React.JSX.Element {
  const t = useTranslate()
  return (
    <Button size="xs" variant="outline" disabled>
      {t('accounts.antigravity.signInGoogle', 'Sign in with Google')}
    </Button>
  )
}

export function AntigravityRefreshButton({
  busy,
  onClick
}: {
  busy: boolean
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('accounts.antigravity.refresh', 'Refresh accounts')}
          disabled={busy}
          onClick={onClick}
        >
          {busy ? (
            <Loader2 className="animate-spin text-muted-foreground" />
          ) : (
            <RefreshCw className="text-muted-foreground" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {t('accounts.antigravity.refresh', 'Refresh accounts')}
      </TooltipContent>
    </Tooltip>
  )
}
