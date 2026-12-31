import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { useMobileAntigravityChatAccountSheet } from './MobileAntigravityChatAccountSheet'
import { AccountUsageLine, type ChatAccountHost } from './MobileAccountUsageLine'
import type { MobileNativeChatNoticeView } from './mobile-native-chat-notice-context'
import type { MobileNativeChatUsageLimit } from '../../status/use-mobile-native-chat-usage-limit'
import { PickerListDrawer } from '../../../../components/sheets/PickerListDrawer'
import { getManagedAccountPrimaryLabel } from '../../../../../../src/shared/agent-accounts/managed-account-display-names'
import { getProviderDisplayName } from '../../../../../../src/shared/agent-usage/display/usage-provider-windows'
import { getActiveCodexAccountIdForRateLimitTarget } from '../../../../accounts/usage/codex-reset-credit'
import { accountSignedOut } from '../../../../accounts/sign-in/use-accounts-screen-sign-in'
import { getCodexAccountDisplayDetail } from '../../../../../../src/shared/agent-accounts/codex-account-display-label'
import { useMobileAccountsSnapshot } from '../../../../accounts/use-mobile-accounts-snapshot'
import { requestProviderAccountSelect } from '../../../../accounts/provider-account-select'
import {
  getAccountUsageReadings,
  type ProviderKey
} from '../../../../accounts/usage/usage-selectors'
import { useHostConnectionInputs } from '../../../../transport/connection/client-context-connection-metrics'
import { hostRpcErrorText } from '../../../../transport/rpc/rpc-refusal-message'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useNow } from '../../../../hooks/use-now'

const SYSTEM_DEFAULT_ID = ''

/** The usage-limit card's account links and their sheets: Antigravity's saved accounts, else the
 *  Claude or Codex drawer, else the host's Accounts page. */
export function useMobileChatAccountSheets(
  agent: string,
  host: ChatAccountHost,
  usageLimit: MobileNativeChatUsageLimit | null | undefined,
  openAccounts: (() => void) | undefined,
  onToast: ((message: string, durationMs?: number) => void) | undefined
): {
  links: Pick<MobileNativeChatNoticeView, 'openAccounts' | 'openAntigravityAccounts'>
  sheets: ReactNode
} {
  const agy = useMobileAntigravityChatAccountSheet(usageLimit?.antigravityAccounts, onToast, host)
  const provider = useMobileChatProviderAccountSheet(agent, host, openAccounts, onToast)
  const links = useMemo(
    () => ({
      ...(provider.open ? { openAccounts: provider.open } : {}),
      ...(agy.open ? { openAntigravityAccounts: agy.open } : {})
    }),
    [provider.open, agy.open]
  )
  return {
    links,
    sheets: (
      <>
        {agy.sheet}
        {provider.sheet}
      </>
    )
  }
}

/** A Claude or Codex chat's "Switch account": its agent's accounts on the paired host in a drawer,
 *  instead of the host's whole Accounts page. Other agents keep `openAccounts`. */
export function useMobileChatProviderAccountSheet(
  agent: string,
  host: ChatAccountHost,
  openAccounts: (() => void) | undefined,
  onToast: ((message: string) => void) | undefined
): { open: (() => void) | undefined; sheet: ReactNode } {
  const provider: ProviderKey | null = agent === 'claude' || agent === 'codex' ? agent : null
  const [visible, setVisible] = useState(false)
  const close = useCallback(() => setVisible(false), [])
  const open = useCallback(() => setVisible(true), [])
  // Why a ref: the session's toast callback may change identity every render.
  const toastRef = useRef(onToast)
  useLayoutEffect(() => {
    toastRef.current = onToast
  }, [onToast])
  const toast = useCallback((message: string) => toastRef.current?.(message), [])
  const { hostId } = host
  // Offline, the stored list may name a selection the desktop has since changed: Accounts says so.
  const offered =
    provider !== null &&
    hostId !== undefined &&
    host.connState === 'connected' &&
    openAccounts &&
    onToast
  // A drop while it loads or shows closes it for good, so a reconnect does not reopen it unasked.
  if (!offered && visible) {
    setVisible(false)
  }
  return {
    open: offered ? open : openAccounts,
    // Mounted only while open, so a chat reads its host's accounts only when asked.
    sheet:
      offered && visible ? (
        <MobileChatProviderAccountSheet
          provider={provider}
          host={{ ...host, hostId }}
          onClose={close}
          onNoChoice={() => {
            close()
            openAccounts()
          }}
          onToast={toast}
        />
      ) : null
  }
}

function MobileChatProviderAccountSheet({
  provider,
  host,
  onClose,
  onNoChoice,
  onToast
}: {
  provider: ProviderKey
  host: ChatAccountHost & { hostId: string }
  onClose: () => void
  /** No saved account to pick, or no list to read: today's Accounts page instead. */
  onNoChoice: () => void
  onToast: (message: string) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const { hostId, client, connState } = host
  const { lastConnectedAt } = useHostConnectionInputs(hostId)
  const accounts = useMobileAccountsSnapshot({ hostId, client, connState, lastConnectedAt })
  const { snapshot, error } = accounts
  const saved = accounts.orderedAccounts[provider]
  const now = useNow(60_000, true)
  // A stored empty list may predate accounts the desktop has since added: wait for the live one.
  const noChoice = error !== null || (accounts.live && saved.length === 0)
  useEffect(() => {
    if (noChoice) {
      onNoChoice()
    }
  }, [noChoice, onNoChoice])
  const activeId = snapshot
    ? ((provider === 'codex' && snapshot.codex.activeAccountIdsByRuntime
        ? getActiveCodexAccountIdForRateLimitTarget(snapshot)
        : snapshot[provider].activeAccountId) ?? SYSTEM_DEFAULT_ID)
    : null
  const readingFor = snapshot ? getAccountUsageReadings(snapshot, provider) : null
  const items = [
    {
      id: SYSTEM_DEFAULT_ID,
      label: t('accounts.screen.default', 'System default'),
      detail: undefined,
      usage: readingFor?.(null) ?? null
    },
    ...saved.map((account) => {
      const label = getManagedAccountPrimaryLabel(account)
      const signedOut =
        snapshot !== null && accountSignedOut(provider, account, activeId || null, snapshot)
      // Codex logins can share an email across workspaces; the Accounts page tells them apart the same way.
      const workspace =
        provider === 'codex'
          ? getCodexAccountDisplayDetail(account, snapshot?.codex.accounts ?? [])
          : null
      const detail = [
        label === account.email ? null : account.email,
        workspace,
        signedOut ? t('accounts.screen.signedOut', 'Signed out') : null
      ]
      return {
        id: account.id,
        label,
        detail: detail.filter(Boolean).join(' · ') || undefined,
        signedOut,
        usage: signedOut ? null : (readingFor?.(account) ?? null)
      }
    })
  ]
  const select = (item: (typeof items)[number]): void => {
    const accountId = item.id
    // Signing an account in again lives on the Accounts page.
    if ('signedOut' in item && item.signedOut) {
      onNoChoice()
      return
    }
    if (!client || accountId === activeId) {
      return
    }
    requestProviderAccountSelect(client, snapshot, provider, accountId || null).catch(
      (e: unknown) => {
        const title = t('accounts.screen.switchFailed', 'Couldn’t switch account')
        const message = hostRpcErrorText(e, t)
        onToast(message ? `${title}. ${message}` : title)
      }
    )
  }
  const agent = getProviderDisplayName(provider)
  return (
    <PickerListDrawer
      visible={accounts.live && !noChoice}
      title={t('chat.usageLimit.providerAccounts', '{{agent}} account', { agent })}
      items={items}
      selectedId={activeId ?? ''}
      onSelect={select}
      onClose={onClose}
      renderDetail={(item) => <AccountUsageLine limits={item.usage} now={now} />}
      accessibilityLabelFor={(item) => [item.label, item.detail].filter(Boolean).join(', ')}
      footnote={t(
        'chat.usageLimit.providerAccountsNote',
        'Changes the account for every {{agent}} chat on this computer.',
        { agent }
      )}
    />
  )
}
