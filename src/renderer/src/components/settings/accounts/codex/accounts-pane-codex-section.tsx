import { AlertTriangle } from 'lucide-react'
import { ManagedRuntimeInstallRow } from '@/components/managed-runtime/ManagedRuntimeInstallRow'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { useManagedRuntimeInstall } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { OpenAIIcon } from '../../../status-bar/accounts/provider-icons'
import { renderCodexSystemDefaultButton } from './accounts-pane-codex-system-default'
import { AccountCardPlaceholder } from '../account-card'
import type { AccountsPaneSectionModel } from '../accounts-pane-types'
import { renderCodexAccountRow } from './accounts-pane-codex-account-row'
import { AccountProvider, useAccountFilter } from '../account-provider'
import { AccountRosterStatus } from '../account-roster-status'
import { managedProviderSummary } from '../managed-provider-summary'
import { getProviderAccountRuntime } from '../../../provider-accounts/provider-account-visibility'
import { getCodexAccountRuntimeLabel } from '../scope/accounts-pane-runtime'
import { getObservedCodexAccountPlan } from '@/lib/provider-accounts/observed-account-plans'
import { SavedAccountList } from '../provider-account-list'
import { orderedAccountList } from '../accounts-pane-order'

export function renderCodexAccountsSection(
  model: AccountsPaneSectionModel,
  t: Translate = translate,
  intlLocale?: string
): React.JSX.Element {
  return <CodexAccounts key="codex-accounts" model={model} t={t} intlLocale={intlLocale} />
}

function CodexAccounts({
  model,
  t,
  intlLocale
}: {
  model: AccountsPaneSectionModel
  t: Translate
  intlLocale?: string
}) {
  const name = 'Codex'
  const { query, match } = useAccountFilter(name)
  const summary = managedProviderSummary(model, 'codex', t)
  const searchText = (account: AccountsPaneSectionModel['visibleCodexAccounts'][number]) => {
    const plan = getObservedCodexAccountPlan(
      model.codexAccountUsage,
      account,
      getProviderAccountRuntime(account)
    )
    return [
      account.email,
      account.displayName,
      account.workspaceLabel,
      account.id,
      plan,
      getCodexAccountRuntimeLabel(account, accountRuntime.label)
    ]
      .filter(Boolean)
      .join(' ')
  }
  const {
    accountRuntime,
    accountRuntimeSentenceLabel,
    accountRuntimeUnavailable,
    activeCodexAccountId,
    activeCodexAuthWarning,
    codexAction,
    codexConfigSync,
    codexConfigSyncWarning,
    isRemoteAccountScope,
    accountOwner,
    systemCodexMissingSignIn,
    visibleCodexAccounts,
    wslCapabilitiesLoading
  } = model
  const runtimeAvailable = typeof window !== 'undefined' && Boolean(window.api?.runtime)
  const managedInstall = useManagedRuntimeInstall(
    accountOwner,
    'codex',
    runtimeAvailable && accountRuntime.runtime === 'host'
  )
  const showManagedInstall =
    managedInstall.kind === 'active' &&
    (managedInstall.snapshot.kind !== 'known' || managedInstall.snapshot.state.source === null)
  const systemLabel = t('auto.components.settings.AccountsPane.f2a265f8c7', 'System default')
  const showSystem = match(
    systemLabel,
    model.systemCodexIdentity?.email,
    model.systemCodexIdentity?.workspaceLabel
  )
  return (
    <AccountProvider
      id="accounts-codex"
      name={name}
      count={summary.count}
      current={summary.current}
      limits={summary.limits}
      matches={showSystem}
      matchedCount={
        query
          ? visibleCodexAccounts.filter((account) => match(searchText(account))).length
          : undefined
      }
      title={
        <span className="flex items-center gap-2">
          <OpenAIIcon size={16} />
          {t('auto.components.settings.AccountsPane.ef91cfa06b', 'Codex')}
        </span>
      }
    >
      <div
        data-settings-search-title={t(
          'auto.components.settings.AccountsPane.bd16d363ed',
          'Codex accounts'
        )}
        className="@container"
      >
        {showManagedInstall ? (
          <div className="border-b border-border py-3">
            <ManagedRuntimeInstallRow observation={managedInstall} agentLabel="Codex" menu={false}>
              {(line, actions) => (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {t('accounts.codex.installTitle', 'Install Codex')}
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
        {/* The System default row already says when nobody has signed in. */}
        {activeCodexAuthWarning && !systemCodexMissingSignIn ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {activeCodexAccountId
                ? t(
                    'auto.components.settings.AccountsPane.75ca9b718e',
                    'Codex reported that the active account needs a fresh sign-in. Re-authenticate it before starting new Codex sessions.'
                  )
                : t(
                    'auto.components.settings.AccountsPane.e4a28e8894',
                    'Sign in to Codex again on {{value0}} before starting new sessions.',
                    { value0: accountRuntimeSentenceLabel }
                  )}
            </span>
          </div>
        ) : null}
        {codexConfigSyncWarning ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {codexConfigSyncWarning === 'managed-home-unavailable'
                ? t(
                    'auto.components.settings.AccountsPane.codexConfigSyncManagedHomeUnavailable',
                    'Ceruden could not read this account’s Codex files just now, so settings may not be syncing. This usually clears on its own, antivirus or a backup tool briefly locks them.'
                  )
                : codexConfigSyncWarning === 'missing-source'
                  ? t(
                      'auto.components.settings.AccountsPane.codexConfigSyncMissingSource',
                      'Codex is still using the settings it last synced because {{value0}} is missing. Restore that file to resume syncing.',
                      { value0: codexConfigSync?.systemConfigPath ?? '' }
                    )
                  : codexConfigSyncWarning === 'blank-source'
                    ? t(
                        'auto.components.settings.AccountsPane.codexConfigSyncBlankSource',
                        'Codex is still using the settings it last synced because {{value0}} is empty. That is expected while a synced folder finishes downloading.',
                        { value0: codexConfigSync?.systemConfigPath ?? '' }
                      )
                    : t(
                        'auto.components.settings.AccountsPane.codexConfigSyncUnreadableSource',
                        "Codex is still using the settings it last synced because {{value0}} could not be read. Check that file's permissions.",
                        { value0: codexConfigSync?.systemConfigPath ?? '' }
                      )}
            </span>
          </div>
        ) : null}
        {!summary.loaded ? (
          <AccountRosterStatus model={model} />
        ) : showManagedInstall &&
          managedInstall.snapshot.kind === 'known' &&
          visibleCodexAccounts.length === 0 &&
          systemCodexMissingSignIn ? (
          <AccountCardPlaceholder>
            {t(
              'settings.accounts.codex.emptyNotInstalled',
              'Install Codex above, then sign in or add an account.'
            )}
          </AccountCardPlaceholder>
        ) : (
          <>
            <SavedAccountList
              {...orderedAccountList(
                model.accountOrder,
                'codex',
                model.codexAccounts.accounts,
                visibleCodexAccounts,
                codexAction !== 'idle' || accountRuntimeUnavailable || wslCapabilitiesLoading
              )}
              resetKey={`${accountOwner.kind}:${accountOwner.kind === 'environment' ? accountOwner.environmentId : 'local'}:${accountRuntime.runtime}:${accountRuntime.wslDistro ?? ''}`}
              t={t}
              getSearchText={searchText}
              emptyState={
                <AccountCardPlaceholder>
                  {systemCodexMissingSignIn
                    ? t(
                        'settings.accounts.codex.emptySignedOut',
                        'Add an account to use Codex on {{value0}}.',
                        { value0: accountRuntimeSentenceLabel }
                      )
                    : isRemoteAccountScope
                      ? t(
                          'auto.components.settings.AccountsPane.remoteEmptyCodexAccounts',
                          'New Codex sessions use the login already on {{value0}}. Add accounts on that server.',
                          { value0: accountRuntimeSentenceLabel }
                        )
                      : t(
                          'auto.components.settings.AccountsPane.b4c9450319',
                          'New Codex sessions use the login already on {{value0}} until you add an account here.',
                          { value0: accountRuntimeSentenceLabel }
                        )}
                </AccountCardPlaceholder>
              }
              renderAccount={(account, handle) =>
                renderCodexAccountRow(account, model, t, intlLocale, handle)
              }
            />
            {showSystem && renderCodexSystemDefaultButton(model, t)}
          </>
        )}
      </div>
    </AccountProvider>
  )
}
