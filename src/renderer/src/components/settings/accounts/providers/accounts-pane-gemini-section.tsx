import { Suspense, useState } from 'react'
import { ExternalLink, Loader2, LogIn, RefreshCw, Terminal } from 'lucide-react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { getRendererAppPlatform } from '@/app-shell/platform/renderer-app-platform'
import { useDetectedAgents } from '@/lib/agent-session/launch/inventory/useDetectedAgents'
import { openAppHttpLinkFromAnchor } from '@/lib/browser/navigation/app-http-link-open'
import { agentSessionInstallCommand } from '../../../../../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { getAccountsGeminiSearchEntries } from '../accounts-gemini-search'
import { translate } from '../../../../i18n/i18n'
import type { Translate } from '../../../../i18n/use-translate'
import { Button } from '../../../ui/button'
import { Label } from '../../../ui/label'
import { Switch } from '../../../ui/switch'
import { useAppStore } from '../../../../store'
import { AgentIcon } from '../../../agent/icons/AgentIcon'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { AccountProvider } from '../account-provider'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import { AgentEnvApiKeySection } from './AgentEnvApiKeySection'

const OnboardingInlineCommandTerminal = lazyWithRetry(
  () =>
    import('../../../onboarding/OnboardingInlineCommandTerminal').then((module) => ({
      default: module.OnboardingInlineCommandTerminal
    })),
  { reloadKey: 'gemini-accounts-inline-command-terminal' }
)

const GEMINI_CLI_DOCS_URL = 'https://github.com/google-gemini/gemini-cli'
const GEMINI_API_KEY_URL = 'https://aistudio.google.com/apikey'

function GeminiAccountsSection({
  model,
  t
}: {
  model: AccountsPaneSectionModel
  t: Translate
}): React.JSX.Element {
  const { localAccountRuntimeSentenceLabel, recordFeatureInteraction, settings, updateSettings } =
    model
  const platform = getRendererAppPlatform()
  const installCommand = agentSessionInstallCommand('gemini', platform)
  const { detectedIds, isRefreshing, refresh } = useDetectedAgents({ kind: 'local' }, 'all')
  const isInstalled = detectedIds === null ? null : detectedIds.includes('gemini')
  const [terminalMode, setTerminalMode] = useState<'install' | 'sign-in' | null>(null)
  const hasSavedApiKey = Boolean(settings.agentDefaultEnv?.gemini?.GEMINI_API_KEY?.trim())
  const current = hasSavedApiKey
    ? t('accounts.gemini.currentApiKey', 'Gemini API key')
    : settings.geminiCliOAuthEnabled
      ? t('accounts.gemini.currentOAuth', 'Google OAuth')
      : undefined

  return (
    <AccountProvider
      key="gemini"
      id="accounts-gemini"
      primary
      name="Gemini CLI"
      current={current}
      limits={
        isInstalled === false && !hasSavedApiKey && !settings.geminiCliOAuthEnabled
          ? null
          : model.geminiUsage
      }
      configured={Boolean(settings.geminiCliOAuthEnabled || hasSavedApiKey)}
      title={
        <span className="flex items-center gap-2">
          <AgentIcon agent="gemini" size={16} />
          {t('accounts.gemini.title', 'Gemini CLI')}
        </span>
      }
      description={t(
        'accounts.gemini.description',
        'Install Gemini CLI and sign in with Google, or connect with a Gemini API key.'
      )}
      action={
        <a
          href={GEMINI_CLI_DOCS_URL}
          target="_blank"
          onClick={openAppHttpLinkFromAnchor}
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {t('auto.components.settings.AgentsPane.fe4d630c94', 'Docs')}
          <ExternalLink className="size-3" />
        </a>
      }
    >
      <div className="space-y-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-sm font-medium">
              {isInstalled === false
                ? t('accounts.gemini.cliNotInstalled', 'Gemini CLI not installed')
                : t('accounts.gemini.cliSignInTitle', 'Gemini CLI sign-in')}
            </p>
            <p className="text-xs text-muted-foreground">
              {isInstalled === false
                ? t(
                    'accounts.gemini.cliNotInstalledHint',
                    'Install Gemini CLI to sign in with Google or run Gemini sessions.'
                  )
                : t(
                    'accounts.gemini.cliSignInHint',
                    'Sign in to Gemini CLI with Google using /auth in the terminal below.'
                  )}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {isInstalled === false && installCommand ? (
              <Button
                type="button"
                size="xs"
                variant={terminalMode === 'install' ? 'secondary' : 'default'}
                onClick={() => setTerminalMode(terminalMode === 'install' ? null : 'install')}
              >
                <Terminal className="size-3" />
                {terminalMode === 'install'
                  ? t('accounts.gemini.hideInstaller', 'Hide installer')
                  : t('accounts.gemini.installCli', 'Install Gemini CLI')}
              </Button>
            ) : (
              <Button
                type="button"
                size="xs"
                variant={terminalMode === 'sign-in' ? 'secondary' : 'default'}
                onClick={() => setTerminalMode(terminalMode === 'sign-in' ? null : 'sign-in')}
              >
                <LogIn className="size-3" />
                {terminalMode === 'sign-in'
                  ? t('accounts.gemini.closeSignIn', 'Close terminal')
                  : t('accounts.gemini.signInCommand', 'Sign in (gemini)')}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={isRefreshing}
              onClick={() => void refresh()}
            >
              {isRefreshing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <RefreshCw className="size-3" />
              )}
              {t('components.native-chat.install.cliRecheck', 'Check again')}
            </Button>
          </div>
        </div>
        {terminalMode ? (
          <Suspense
            fallback={
              <p className="text-xs text-muted-foreground">
                {t('accounts.gemini.loadingTerminal', 'Starting terminal...')}
              </p>
            }
          >
            <OnboardingInlineCommandTerminal
              command={terminalMode === 'install' && installCommand ? installCommand : 'gemini'}
              title={
                terminalMode === 'install'
                  ? t('accounts.gemini.installCli', 'Install Gemini CLI')
                  : t('accounts.gemini.signInTitle', 'Gemini CLI sign-in')
              }
              ariaLabel={
                terminalMode === 'install'
                  ? t('accounts.gemini.installTerminalLabel', 'Install Gemini CLI terminal')
                  : t('accounts.gemini.signInTerminalLabel', 'Gemini CLI sign-in terminal')
              }
              description={
                terminalMode === 'install'
                  ? t(
                      'accounts.gemini.installInstructions',
                      'Press Enter to install @google/gemini-cli. Ceruden will detect it automatically when installation finishes.'
                    )
                  : t(
                      'accounts.gemini.signInInstructions',
                      'Press Enter to start Gemini CLI, then run /auth to sign in with Google.'
                    )
              }
              autoScrollIntoView={false}
              terminalTopMarginPx={4}
              terminalHeightPx={220}
              worktreeId={`gemini-accounts-${terminalMode}-terminal`}
              onCommandFinished={() => {
                void refresh()
              }}
            />
          </Suspense>
        ) : null}
      </div>

      <AgentEnvApiKeySection
        agent="gemini"
        envName="GEMINI_API_KEY"
        label={t('accounts.gemini.apiKeyLabel', 'Gemini API key (GEMINI_API_KEY)')}
        helpText={t(
          'accounts.gemini.apiKeyHelp',
          'Passed as GEMINI_API_KEY to Gemini CLI chats and terminals.'
        )}
        savedToast={t('accounts.gemini.apiKeySavedToast', 'Gemini API key saved.')}
        saveFailedText={t(
          'accounts.gemini.apiKeySaveFailed',
          'Could not save the Gemini API key. Try again.'
        )}
        removeFailedText={t(
          'accounts.gemini.apiKeyRemoveFailed',
          'Could not remove the Gemini API key. Try again.'
        )}
        getKeyUrl={GEMINI_API_KEY_URL}
        settings={settings}
        updateSettings={updateSettings}
      />

      <SearchableSetting
        title={t('auto.components.settings.AccountsPane.0c7f915b01', 'Use Gemini CLI credentials')}
        description={t(
          'auto.components.settings.AccountsPane.d676c41fc6',
          'Ceruden reads local OAuth credentials issued to Gemini CLI to sign in to Google. CLI updates may break sign-in. Use at your own risk.'
        )}
        keywords={getAccountsGeminiSearchEntries()[0]?.keywords}
        className="flex items-center justify-between gap-4 border-t border-border py-3"
      >
        <div className="space-y-0.5">
          <Label>
            {t(
              'auto.components.settings.AccountsPane.96f3649526',
              'Use Gemini CLI credentials (experimental)'
            )}
          </Label>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.settings.AccountsPane.c2aee76420',
              'Ceruden reads local OAuth credentials issued to Gemini CLI to sign in to Google for {{value0}}. CLI updates may break sign-in. Use at your own risk.',
              { value0: localAccountRuntimeSentenceLabel }
            )}
          </p>
        </div>
        <Switch
          aria-label={t(
            'auto.components.settings.AccountsPane.96f3649526',
            'Use Gemini CLI credentials (experimental)'
          )}
          checked={settings.geminiCliOAuthEnabled}
          onCheckedChange={(checked) => {
            recordFeatureInteraction('usage-tracking')
            updateSettings({
              geminiCliOAuthEnabled: checked
            })
            // Usage polls only while its status bar item shows; older profiles saved a list without it.
            const ui = useAppStore.getState()
            if (checked && !ui.statusBarItems.includes('gemini')) {
              ui.toggleStatusBarItem('gemini')
            }
          }}
        />
      </SearchableSetting>
    </AccountProvider>
  )
}

export function renderGeminiAccountsSection(
  model: AccountsPaneSectionModel,
  t: Translate = translate
): React.JSX.Element {
  return <GeminiAccountsSection key="gemini" model={model} t={t} />
}
