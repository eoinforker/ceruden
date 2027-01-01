import { Suspense, useCallback, useEffect, useState } from 'react'
import { ExternalLink, Loader2, LogIn, RefreshCw, ShieldCheck } from 'lucide-react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useManagedRuntimeInstall } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Badge } from '../../../ui/badge'
import { Button } from '../../../ui/button'
import type { GrokAccountStatus } from '../../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { formatRateLimitUserFacingError } from '../../../../../../shared/agent-usage/status-copy/rate-limit-user-facing-error'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import { AccountProvider } from '../account-provider'
import { ACCOUNTS_SECTION_IDS, getAccountsGrokSearchEntries } from '../accounts-search'
import { appStoreActions } from '@/store/actions'
import { AgentEnvApiKeySection } from './AgentEnvApiKeySection'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'grok-accounts-inline-command-terminal' }
)

const LOCAL_TARGET: RuntimeClientTarget = { kind: 'local' }
const GROK_CLI_DOCS_URL = 'https://docs.x.ai/build/overview'
const XAI_API_KEY_URL = 'https://console.x.ai/'

export function GrokAccountsSection(): React.JSX.Element {
  const t = useTranslate()
  const refreshGrokRateLimits = appStoreActions.refreshGrokRateLimits
  const updateSettings = appStoreActions.updateSettings
  const settings = useAppStoreKey('settings')
  const grokUsage = useAppStoreKey('rateLimits', (rateLimits) => rateLimits.grok)
  const runtimeAvailable = typeof window !== 'undefined' && Boolean(window.api?.runtime)
  const managedInstall = useManagedRuntimeInstall(LOCAL_TARGET, 'grok', runtimeAvailable)
  const [status, setStatus] = useState<GrokAccountStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)
  const hasSavedApiKey = Boolean(settings?.agentDefaultEnv?.grok?.XAI_API_KEY?.trim())

  const loadStatus = useCallback(async (): Promise<void> => {
    try {
      const next = await window.api.grokAccounts.getStatus()
      setStatus(next)
    } catch (error) {
      console.error('Failed to load Grok account status:', error)
      setStatus({
        signedIn: false,
        email: null,
        teamId: null,
        tokenFresh: false,
        error: error instanceof Error ? error.message : 'Unable to read Grok sign-in'
      })
    } finally {
      setLoading(false)
    }
  }, [])

  // Usage refreshes can change sign-in state; reload status on arrival.
  useEffect(() => {
    void loadStatus()
  }, [loadStatus, grokUsage?.updatedAt])

  const handleRefreshUsage = async (): Promise<void> => {
    setRefreshing(true)
    try {
      await refreshGrokRateLimits()
      await loadStatus()
    } finally {
      setRefreshing(false)
    }
  }

  const signedIn = status?.signedIn === true
  const tokenFresh = status?.tokenFresh === true
  const usageUnsupported =
    status?.usageSupported === false || grokUsage?.usageMetadata?.unsupportedUsage === true
  // Unified billing has monthly included usage instead of weekly credits; keep its usage row visible.
  const usageIsWeekly = Boolean(grokUsage?.weekly)
  const usageWindow = grokUsage?.weekly ?? grokUsage?.monthly ?? null
  // Explain unreported usage instead of hiding the row or implying healthy allowance (#15740).
  const unavailableReason =
    signedIn && !usageWindow && grokUsage?.status === 'unavailable'
      ? formatRateLimitUserFacingError(grokUsage.error, t) || null
      : null
  const showManagedInstall =
    managedInstall.kind === 'active' &&
    (managedInstall.snapshot.kind !== 'known' || managedInstall.snapshot.state.source === null)
  const current = signedIn
    ? (status?.email ?? t('auto.components.settings.GrokAccountsSection.b2c3d4e5f6', 'Signed in'))
    : hasSavedApiKey
      ? t('accounts.grok.currentApiKey', 'xAI API key')
      : undefined

  return (
    <AccountProvider
      id={ACCOUNTS_SECTION_IDS.grok}
      primary
      name="Grok (xAI)"
      current={current}
      limits={grokUsage}
      configured={signedIn || hasSavedApiKey}
      title={
        <span className="flex items-center gap-2">
          <AgentIcon agent="grok" size={16} />
          {t('auto.components.settings.GrokAccountsSection.a1b2c3d4e5', 'Grok (xAI)')}
        </span>
      }
      description={t(
        'accounts.grok.description',
        'Install Grok, sign in with grok login, or connect with an xAI API key.'
      )}
      action={
        <a
          href={GROK_CLI_DOCS_URL}
          target="_blank"
          onClick={openAppHttpLinkFromAnchor}
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {t('auto.components.settings.GrokAccountsSection.0d8e77bc40', 'Grok CLI docs')}
          <ExternalLink className="size-3" />
        </a>
      }
    >
      {showManagedInstall ? (
        <div className="border-b border-border py-3">
          <ManagedRuntimeInstallRow observation={managedInstall} agentLabel="Grok" menu={false}>
            {(line, actions) => (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {t('accounts.grok.installGrok', 'Install Grok')}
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

      <div className="space-y-2 py-3">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={cn(
              'mt-0.5 size-4 shrink-0',
              signedIn && tokenFresh ? 'text-foreground' : 'text-muted-foreground'
            )}
          />
          <div className="min-w-0 flex-1 space-y-1">
            {loading ? (
              <p className="text-xs text-muted-foreground">
                {t('auto.components.settings.GrokAccountsSection.ad47a33f72', 'Loading…')}
              </p>
            ) : signedIn ? (
              <>
                <p className="truncate text-xs font-medium">
                  {status?.email ??
                    t('auto.components.settings.GrokAccountsSection.b2c3d4e5f6', 'Signed in')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tokenFresh
                    ? t(
                        'auto.components.settings.GrokAccountsSection.b36fa2c908',
                        'Signed in. Ceruden reads the Grok CLI session stored on disk.'
                      )
                    : usageUnsupported
                      ? t(
                          'auto.lib.rateLimits.errors.grokSignInExpired',
                          'Grok sign-in expired: run grok on the computer running Ceruden; sign in if prompted. No chat message is needed.'
                        )
                      : t(
                          'auto.components.settings.GrokAccountsSection.f08c41de73',
                          'Session expired: run grok on the computer running Ceruden and wait for it to start. If prompted, complete sign-in, then click Refresh usage. No chat message is needed.'
                        )}
                </p>
              </>
            ) : (
              <>
                <p className="text-xs font-medium">
                  {t(
                    'auto.components.settings.GrokAccountsSection.e5f6a7b8c9',
                    'Not signed in to Grok CLI'
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'auto.components.settings.GrokAccountsSection.f6a7b8c9d0',
                    'In a terminal, run grok login, then click Refresh usage here.'
                  )}
                </p>
              </>
            )}
            {status?.error ? <p className="text-xs text-destructive">{status.error}</p> : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant={loginOpen ? 'secondary' : signedIn && tokenFresh ? 'outline' : 'default'}
              size="xs"
              onClick={() => setLoginOpen((open) => !open)}
            >
              <LogIn className="size-3" />
              {loginOpen
                ? t('accounts.grok.closeLogin', 'Close terminal')
                : t('accounts.grok.signInCommand', 'Sign in (grok login)')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={refreshing}
              onClick={() => void handleRefreshUsage()}
            >
              {refreshing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3" />
              )}
              {t('auto.components.settings.GrokAccountsSection.3325d996cb', 'Refresh usage')}
            </Button>
          </div>
        </div>
        {loginOpen ? (
          <Suspense
            fallback={
              <p className="text-xs text-muted-foreground">
                {t('accounts.grok.loadingTerminal', 'Starting terminal...')}
              </p>
            }
          >
            <OnboardingInlineCommandTerminal
              command="grok login"
              title={t('accounts.grok.signInTitle', 'Grok sign-in')}
              ariaLabel={t('accounts.grok.signInTerminalLabel', 'Grok sign-in terminal')}
              description={t(
                'accounts.grok.signInInstructions',
                'Press Enter to run grok login and complete sign-in in your browser.'
              )}
              autoScrollIntoView={false}
              terminalTopMarginPx={4}
              terminalHeightPx={220}
              worktreeId="grok-accounts-login-terminal"
              onCommandFinished={() => {
                void handleRefreshUsage()
              }}
            />
          </Suspense>
        ) : null}
      </div>

      <AgentEnvApiKeySection
        agent="grok"
        envName="XAI_API_KEY"
        label={t('accounts.grok.apiKeyLabel', 'xAI API key (XAI_API_KEY)')}
        helpText={t(
          'accounts.grok.apiKeyHelp',
          'Passed as XAI_API_KEY to Grok chats and terminals.'
        )}
        savedToast={t('accounts.grok.apiKeySavedToast', 'xAI API key saved.')}
        saveFailedText={t(
          'accounts.grok.apiKeySaveFailed',
          'Could not save the xAI API key. Try again.'
        )}
        removeFailedText={t(
          'accounts.grok.apiKeyRemoveFailed',
          'Could not remove the xAI API key. Try again.'
        )}
        getKeyUrl={XAI_API_KEY_URL}
        settings={settings}
        updateSettings={updateSettings}
      />

      {usageWindow ? (
        <SearchableSetting
          title={
            usageIsWeekly
              ? t('auto.components.settings.GrokAccountsSection.a8f3e2c1b4', 'Weekly credits')
              : t('auto.components.settings.GrokAccountsSection.e6dadc1e2b', 'Monthly usage')
          }
          description={
            usageIsWeekly
              ? t(
                  'auto.components.settings.GrokAccountsSection.b7e2d9f0a3',
                  'Same weekly credit % as the grok /usage screen in the terminal.'
                )
              : t(
                  'auto.components.settings.GrokAccountsSection.75e396bf42',
                  'Included monthly usage for Grok unified-billing accounts.'
                )
          }
          keywords={getAccountsGrokSearchEntries()[0]?.keywords}
          className="border-t border-border py-3"
        >
          <div className="flex items-center gap-2 text-xs">
            <Badge variant="secondary" className="tabular-nums">
              {Math.round(usageWindow.usedPercent)}%
            </Badge>
            {usageWindow.resetDescription ? (
              <span className="text-muted-foreground">
                {t('auto.components.settings.GrokAccountsSection.c6d1a8f4e2', 'Resets {{when}}', {
                  when: usageWindow.resetDescription
                })}
              </span>
            ) : null}
            {grokUsage?.usageMetadata?.authProvenance ? (
              <span className="truncate text-muted-foreground">
                {grokUsage.usageMetadata.authProvenance}
              </span>
            ) : null}
          </div>
        </SearchableSetting>
      ) : unavailableReason ? (
        <SearchableSetting
          title={t('auto.components.settings.GrokAccountsSection.0bb18642b7', 'Usage')}
          description={t(
            'auto.components.settings.GrokAccountsSection.a8f4139350',
            'Grok reported no usage percentage for this account.'
          )}
          keywords={getAccountsGrokSearchEntries()[0]?.keywords}
          className="border-t border-border py-3"
        >
          <p className="text-xs text-muted-foreground">{unavailableReason}</p>
        </SearchableSetting>
      ) : null}
    </AccountProvider>
  )
}
