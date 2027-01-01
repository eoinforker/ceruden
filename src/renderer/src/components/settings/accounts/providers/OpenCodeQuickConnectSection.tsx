import { Suspense, useState } from 'react'
import { Loader2, LogIn, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { useTranslate } from '@/i18n/use-translate'
import { useManagedRuntimeInstall } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { relearnHostStructuredAgents } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useAppStore } from '@/store/index'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import type { FreeStarterSetupResult } from '../../../../../../shared/onboarding/free-starter'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { Button } from '../../../ui/button'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'opencode-accounts-inline-command-terminal' }
)

const FREE_STARTER_TIMEOUT_MS = 180_000

async function runEnableFreeStarter({
  onRefreshAccounts,
  readyText,
  failedText,
  onError,
  onFinish
}: {
  onRefreshAccounts: () => Promise<void>
  readyText: string
  failedText: string
  onError: (message: string) => void
  onFinish: () => void
}): Promise<void> {
  try {
    const result = await callRuntimeRpc<FreeStarterSetupResult>(
      { kind: 'local' },
      'onboarding.setupFreeStarter',
      {},
      { timeoutMs: FREE_STARTER_TIMEOUT_MS, wake: true }
    )
    if (!result.ok) {
      onError(result.message || failedText)
      return
    }
    await Promise.all([
      useAppStore
        .getState()
        .refreshDetectedAgents(undefined, { wakeWslDistro: true, userInitiated: true })
        .catch(() => undefined),
      relearnHostStructuredAgents(LOCAL_EXECUTION_HOST_ID, null, undefined).catch(() => undefined),
      onRefreshAccounts().catch(() => undefined)
    ])
    toast.success(readyText)
  } catch (cause) {
    onError(cause instanceof Error ? cause.message : failedText)
  } finally {
    onFinish()
  }
}

/** In-app OpenCode setup: 1-click managed install, Free Starter (no account), and provider auth login. */
export function OpenCodeQuickConnectSection({
  target,
  agentLabel,
  authTerminalOpen,
  onAuthTerminalOpenChange,
  onRefreshAccounts
}: {
  target: RuntimeClientTarget
  agentLabel: string
  authTerminalOpen: boolean
  onAuthTerminalOpenChange: (open: boolean) => void
  onRefreshAccounts: () => Promise<void>
}): React.JSX.Element | null {
  const t = useTranslate()
  const isLocal = target.kind === 'local'
  const runtimeAvailable = typeof window !== 'undefined' && Boolean(window.api?.runtime)
  const managedInstall = useManagedRuntimeInstall(target, 'opencode', runtimeAvailable)
  const [freeStarterPending, setFreeStarterPending] = useState(false)
  const [freeStarterError, setFreeStarterError] = useState<string | null>(null)

  const showManagedInstall =
    managedInstall.kind === 'active' &&
    (managedInstall.snapshot.kind !== 'known' || managedInstall.snapshot.state.source === null)

  async function handleEnableFreeStarter(): Promise<void> {
    if (freeStarterPending || !isLocal) {
      return
    }
    setFreeStarterPending(true)
    setFreeStarterError(null)
    await runEnableFreeStarter({
      onRefreshAccounts,
      readyText: t(
        'accounts.opencode.freeStarterReady',
        'OpenCode Free Starter is ready. You can start chatting without an account.'
      ),
      failedText: t(
        'accounts.opencode.freeStarterFailed',
        'Could not set up OpenCode Free Starter right now. Try again.'
      ),
      onError: setFreeStarterError,
      onFinish: () => {
        setFreeStarterPending(false)
      }
    })
  }

  if (!showManagedInstall && !isLocal) {
    return null
  }

  return (
    <>
      {showManagedInstall ? (
        <div className="border-b border-border py-3">
          <ManagedRuntimeInstallRow
            observation={managedInstall}
            agentLabel={agentLabel}
            menu={false}
          >
            {(line, actions) => (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {t('accounts.opencode.installTitle', 'Install OpenCode')}
                  </p>
                  <div className="mt-0.5">{line}</div>
                </div>
                {actions ? (
                  <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
                ) : null}
              </div>
            )}
          </ManagedRuntimeInstallRow>
        </div>
      ) : null}

      {isLocal ? (
        <div className="space-y-2 border-b border-border py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="xs"
              disabled={freeStarterPending}
              onClick={() => void handleEnableFreeStarter()}
            >
              {freeStarterPending ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Sparkles className="size-3" />
              )}
              {freeStarterPending
                ? t('accounts.opencode.enablingFreeStarter', 'Setting up Free Starter...')
                : t('accounts.opencode.enableFreeStarter', 'Enable Free Starter (no account)')}
            </Button>
            <Button
              type="button"
              size="xs"
              variant={authTerminalOpen ? 'secondary' : 'outline'}
              onClick={() => onAuthTerminalOpenChange(!authTerminalOpen)}
            >
              <LogIn className="size-3" />
              {authTerminalOpen
                ? t('accounts.opencode.closeAuthTerminal', 'Close terminal')
                : t('accounts.opencode.connectProvider', 'Connect provider (opencode auth login)')}
            </Button>
          </div>
          {freeStarterError ? (
            <p role="alert" className="text-xs text-destructive">
              {freeStarterError}
            </p>
          ) : null}
          {authTerminalOpen ? (
            <Suspense
              fallback={
                <p className="text-xs text-muted-foreground">
                  {t('accounts.opencode.loadingTerminal', 'Starting terminal...')}
                </p>
              }
            >
              <OnboardingInlineCommandTerminal
                command="opencode auth login"
                title={t('accounts.opencode.authTerminalTitle', 'Connect OpenCode provider')}
                ariaLabel={t(
                  'accounts.opencode.authTerminalLabel',
                  'Connect OpenCode provider terminal'
                )}
                description={t(
                  'accounts.opencode.authTerminalInstructions',
                  'Press Enter to run opencode auth login and pick a provider to sign in.'
                )}
                autoScrollIntoView={false}
                terminalTopMarginPx={4}
                terminalHeightPx={220}
                worktreeId="opencode-accounts-auth-login-terminal"
                onCommandFinished={() => {
                  void onRefreshAccounts()
                  void useAppStore
                    .getState()
                    .refreshDetectedAgents(undefined, { wakeWslDistro: true, userInitiated: true })
                }}
              />
            </Suspense>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
