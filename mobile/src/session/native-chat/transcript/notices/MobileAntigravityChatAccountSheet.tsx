import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { PickerListDrawer } from '../../../../components/sheets/PickerListDrawer'
import { getOptionalEmailAccountPrimaryLabel } from '../../../../../../src/shared/agent-accounts/managed-account-display-names'
import { getProviderDisplayName } from '../../../../../../src/shared/agent-usage/display/usage-provider-windows'
import type { AccountsSnapshot } from '../../../../accounts/accounts-snapshot'
import { resolveAntigravityAccountView } from '../../../../accounts/antigravity-account-usage-view'
import { useMobileAccountsSnapshot } from '../../../../accounts/use-mobile-accounts-snapshot'
import { useNow } from '../../../../hooks/use-now'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { useHostConnectionInputs } from '../../../../transport/connection/client-context-connection-metrics'
import {
  antigravityChatAccountId,
  antigravitySwitchedMessage,
  antigravitySwitchFailedTitle,
  type AntigravityChatAccounts
} from '../../../../accounts/antigravity-account-switch'
import type { AntigravityAccountState } from '../../../../accounts/provider-account-operations'
import { AccountUsageLine, type ChatAccountHost } from './MobileAccountUsageLine'

/** The chat's Antigravity account sheet and the row's way to open it; null `open` offers none. */
export function useMobileAntigravityChatAccountSheet(
  accounts: AntigravityChatAccounts | null | undefined,
  onToast: ((message: string, durationMs?: number) => void) | undefined,
  host?: ChatAccountHost
): { open: (() => void) | undefined; sheet: ReactNode } {
  // A copy, so a switch that frees the row (and drops `accounts`) leaves the sheet open.
  const [shown, setShown] = useState<AntigravityChatAccounts | null>(null)
  const close = useCallback(() => setShown(null), [])
  const open = useCallback(() => setShown(accounts ?? null), [accounts])
  // Why a ref: the session's toast callback may change identity every render.
  const toastRef = useRef(onToast)
  useLayoutEffect(() => {
    toastRef.current = onToast
  }, [onToast])
  // The switch message runs two lines, so it stays up long enough to read.
  const toast = useCallback((message: string) => toastRef.current?.(message, 4_000), [])
  return {
    open: accounts && onToast ? open : undefined,
    sheet: onToast ? (
      <MobileAntigravityChatAccountSheet
        accounts={shown}
        host={host}
        onClose={close}
        onToast={toast}
      />
    ) : null
  }
}

/** Subscribes to the host's accounts snapshot only while the drawer is open. */
function AntigravityUsageSnapshotReader({
  host,
  onSnapshot
}: {
  host: ChatAccountHost & { hostId: string }
  onSnapshot: (snapshot: AccountsSnapshot | null) => void
}): null {
  const { lastConnectedAt } = useHostConnectionInputs(host.hostId)
  const { snapshot } = useMobileAccountsSnapshot({
    hostId: host.hostId,
    client: host.client,
    connState: host.connState,
    lastConnectedAt
  })
  useEffect(() => {
    onSnapshot(snapshot)
  }, [snapshot, onSnapshot])
  return null
}

/** A usage-limited Antigravity chat's "Switch Account": its host's saved accounts; a pick moves the
 *  chat at its next message. Owned by the chat, so a switch that frees the row still finishes. */
export function MobileAntigravityChatAccountSheet({
  accounts,
  host,
  onClose,
  onToast
}: {
  accounts: AntigravityChatAccounts | null
  host?: ChatAccountHost
  onClose: () => void
  onToast: (message: string) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const [state, setState] = useState<AntigravityAccountState | null>(null)
  const [snapshot, setSnapshot] = useState<AccountsSnapshot | null>(null)
  const visible = accounts !== null
  const now = useNow(60_000, visible)
  useEffect(() => {
    if (!accounts) {
      return
    }
    let current = true
    // Another surface may have switched or saved an account since this chat last looked.
    accounts.list().then(
      (next) => {
        if (!current) {
          return
        }
        // Removed elsewhere since the host offered the switch: nothing left to pick.
        if (next.accounts.length === 0) {
          onClose()
          return
        }
        setState(next)
      },
      (error: unknown) => {
        if (current) {
          onToast(failureText(t, error))
          onClose()
        }
      }
    )
    return () => {
      current = false
      setState(null)
      setSnapshot(null)
    }
  }, [accounts, onClose, onToast, t])
  const usageById = useMemo(() => {
    if (!state || !snapshot) {
      return null
    }
    const view = resolveAntigravityAccountView({
      listedState: state,
      snapshot,
      pendingSwitch: null
    })
    return new Map(
      view.rows.map((row) => [
        row.id,
        row.usage.kind === 'live' || row.usage.kind === 'cached' ? row.usage.limits : null
      ])
    )
  }, [state, snapshot])
  const selectedId = state ? (antigravityChatAccountId(state) ?? '') : ''
  const select = (accountId: string): void => {
    if (!accounts || accountId === selectedId) {
      return
    }
    accounts.select(accountId).then(
      (next) =>
        onToast(
          next
            ? antigravitySwitchedMessage(t, next, accountId)
            : t(
                'chat.usageLimit.accountUnavailable',
                'This chat cannot move to another account. Hand it off to another agent instead.'
              )
        ),
      (error: unknown) => onToast(failureText(t, error))
    )
  }
  const savedLabel = t('accounts.screen.antigravitySaved', 'Saved Google account')
  const agent = getProviderDisplayName('antigravity')
  return (
    <>
      {visible && host?.hostId !== undefined ? (
        <AntigravityUsageSnapshotReader
          host={{ ...host, hostId: host.hostId }}
          onSnapshot={setSnapshot}
        />
      ) : null}
      <PickerListDrawer
        visible={visible}
        title={t('chat.usageLimit.providerAccounts', '{{agent}} account', { agent })}
        loading={visible && state === null}
        items={(state?.accounts ?? []).map((account) => {
          const label = getOptionalEmailAccountPrimaryLabel(account, savedLabel)
          return {
            id: account.id,
            label,
            detail: account.email && label !== account.email ? account.email : undefined,
            usage: usageById?.get(account.id) ?? null
          }
        })}
        selectedId={selectedId}
        onSelect={(item) => select(item.id)}
        onClose={onClose}
        renderDetail={(item) => <AccountUsageLine limits={item.usage} now={now} />}
        accessibilityLabelFor={(item) => [item.label, item.detail].filter(Boolean).join(', ')}
        footnote={t(
          'chat.usageLimit.providerAccountsNote',
          'Changes the account for every {{agent}} chat on this computer.',
          { agent }
        )}
      />
    </>
  )
}

function failureText(t: ReturnType<typeof useMobileTranslation>, error: unknown): string {
  const title = antigravitySwitchFailedTitle(t)
  return error instanceof Error && error.message ? `${title} ${error.message}` : title
}
