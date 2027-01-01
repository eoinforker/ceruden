import React from 'react'
import { Loader2, LogIn, LogOut, UsersRound } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator
} from '@/components/ui/dropdown-menu'
import { ProfileFace, ProfileFaceMenu } from '@/components/sidebar/chrome/ProfileFace'
import { SidebarPagesSubmenu } from '@/components/sidebar/chrome/SidebarPagesMenu'
import { appStoreActions } from '@/store/actions'
import { useAppRailTriggerFocus } from './app-rail-menu-focus'
import type { AppRailAccount } from './AppRailAccountMenu'

export type AppRailAccountMenuContentProps = {
  account: AppRailAccount | null
  placement: 'rail' | 'foot'
  onRequestSignOut: () => void
  triggerRef: React.RefObject<HTMLButtonElement | null>
  viewAtOpenRef: React.RefObject<string | null>
}

export function AppRailAccountMenuContent({
  account,
  placement,
  onRequestSignOut,
  triggerRef,
  viewAtOpenRef
}: AppRailAccountMenuContentProps): React.JSX.Element {
  const t = useTranslate()
  const atFoot = placement === 'foot'
  const canSignIn = useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) => cerudenProfileAuthStatus?.configured === true
  )
  const reconnect = useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) => cerudenProfileAuthStatus?.state === 'reconnect-required'
  )
  const signingIn = useAppStoreKey('cerudenProfileSignInProgress', (cerudenProfileSignInProgress) =>
    Boolean(cerudenProfileSignInProgress)
  )
  const refocusTrigger = useAppRailTriggerFocus(triggerRef)

  return (
    <DropdownMenuContent
      side={atFoot ? 'top' : 'right'}
      align="end"
      sideOffset={8}
      className="w-52"
      onCloseAutoFocus={(event) => {
        // A settings deep link can leave focus on body even when we suppress Radix's own return.
        refocusTrigger(event)
        if (
          useAppStore.getState().activeView === 'settings' &&
          viewAtOpenRef.current !== 'settings'
        ) {
          event.preventDefault()
        }
      }}
    >
      {account ? (
        <div className="flex min-w-0 items-center gap-2 px-1.5 py-1.5">
          {atFoot ? (
            <ProfileFace className="size-8" />
          ) : (
            <span
              aria-hidden
              className={cn(
                'flex shrink-0 items-center justify-center rounded-full bg-foreground/15 font-semibold text-foreground size-5 text-[10px]'
              )}
            >
              {account.initial}
            </span>
          )}
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium" title={account.name}>
              {account.name}
            </div>
            {account.email && account.email !== account.name ? (
              <div className="truncate text-[11px] text-muted-foreground" title={account.email}>
                {account.email}
              </div>
            ) : null}
          </div>
        </div>
      ) : canSignIn ? (
        <DropdownMenuItem
          disabled={signingIn}
          onSelect={() => void useAppStore.getState().connectCurrentCerudenProfile()}
        >
          {signingIn ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <LogIn className="size-3.5" />
          )}
          {signingIn
            ? t('auto.components.CerudenSignInProgress.signingIn', 'Signing in…')
            : reconnect
              ? t('auto.components.settings.cerudenAccount.signInAgain', 'Sign in again')
              : t('appRail.signIn', 'Sign in')}
        </DropdownMenuItem>
      ) : null}
      {account || canSignIn ? <DropdownMenuSeparator /> : null}
      <ProfileFaceMenu />
      {atFoot ? <SidebarPagesSubmenu /> : null}
      <DropdownMenuItem
        onSelect={() => {
          appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
          appStoreActions.openSettingsPage()
        }}
      >
        <UsersRound className="size-3.5" />
        {t('sidebar.profile.accounts', 'Accounts and usage')}
      </DropdownMenuItem>
      {account ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onRequestSignOut}>
            <LogOut className="size-3.5" />
            {t('auto.components.settings.cerudenAccount.signOut', 'Sign out')}
          </DropdownMenuItem>
        </>
      ) : null}
    </DropdownMenuContent>
  )
}
