import React, { useMemo, useRef, useState } from 'react'
import { User } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { cn } from '@/lib/class-names'
import type { CerudenProfileCloudSummary } from '../../../../shared/ceruden-profiles/ceruden-profiles'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { ProfileFace } from '@/components/sidebar/chrome/ProfileFace'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useLatchedOpen } from '@/app-shell/root-surfaces/use-latched-open'
import { getTitlebarSidebarToggle } from '@/app-shell/chrome/titlebar-sidebar-toggle-ref'
import { APP_RAIL_ICON_SIZE, APP_RAIL_ICON_STROKE_WIDTH, AppRailButton } from './AppRailButton'

const LazyAppRailAccountMenuContent = lazyWithRetry(
  () =>
    import('./AppRailAccountMenuContent').then((module) => ({
      default: module.AppRailAccountMenuContent
    })),
  { reloadKey: 'app-rail-account-menu-content' }
)

const LazyCerudenProfileSignOutConfirmDialog = lazyWithRetry(
  () =>
    import('@/components/ceruden-profiles/CerudenProfileSignOutConfirmDialog').then((module) => ({
      default: module.CerudenProfileSignOutConfirmDialog
    })),
  { reloadKey: 'ceruden-profile-sign-out-confirm-dialog' }
)

export type AppRailAccount = { name: string; email: string | undefined; initial: string }

/** How the signed-in account reads on the rail: its name (else email, else `fallbackName`) and that name's initial. */
export function appRailAccount(
  cloud: CerudenProfileCloudSummary | undefined,
  fallbackName: string
): AppRailAccount {
  const email = cloud?.email.trim() || undefined
  const name = cloud?.displayName?.trim() || email || fallbackName
  // Array.from so an initial outside the BMP (an emoji, CJK extension) stays one whole character.
  const initial = (Array.from(name)[0] ?? '?').toLocaleUpperCase()
  return { name, email, initial }
}

/**
 * The account / profile button on the rail or sidebar footer, opening a menu strictly for
 * Account, Profile/Avatar, and Sign in/out.
 */
export function AppRailAccountMenu({
  tabStop,
  placement = 'rail'
}: {
  tabStop: boolean
  /** `foot`: your face at the sidebar's foot, beside its own Settings and Help buttons. */
  placement?: 'rail' | 'foot'
}): React.JSX.Element {
  const atFoot = placement === 'foot'
  const t = useTranslate()
  const signedIn = useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) => cerudenProfileAuthStatus?.state === 'connected'
  )
  // A stable store reference, so the rail re-renders only when the auth status changes.
  const cloud = useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) => cerudenProfileAuthStatus?.cloud
  )
  const fallbackName = t('auto.components.settings.cerudenAccount.account', 'Ceruden account')
  const account = useMemo(
    () => (signedIn ? appRailAccount(cloud, fallbackName) : null),
    [signedIn, cloud, fallbackName]
  )
  // The sign-out dialog opens from a menu row, so it has no trigger of its own to hand focus back to.
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const viewAtOpenRef = useRef<string | null>(null)
  // The account button, or, if the rail went away while the dialog was open, the titlebar's sidebar toggle (the same
  // fallback the rail uses when it unmounts with focus).
  const signOutReturnTarget = (): HTMLElement | null =>
    triggerRef.current?.isConnected ? triggerRef.current : getTitlebarSidebarToggle()
  const [menuOpen, setMenuOpen] = useState(false)
  const hasOpenedMenu = useLatchedOpen(menuOpen)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const hasOpenedSignOut = useLatchedOpen(signOutOpen)
  const [signingOut, setSigningOut] = useState(false)

  const label = atFoot ? t('sidebar.profile.label', 'You') : t('appRail.account', 'Account')

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const result = await useAppStore.getState().signOutCurrentCerudenProfile()
    setSigningOut(false)
    if (result) {
      setSignOutOpen(false)
    }
  }

  // The avatar has no tile or ring: its fill strengthens on hover and open.
  const face = account ? (
    <span
      aria-hidden
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/15 text-[10px] font-semibold text-foreground transition-colors',
        'group-hover:bg-foreground/25 group-aria-expanded:bg-foreground/25',
        // Forced colors drop the fill, so outline the circle and mark open with the system highlight.
        'forced-colors:border forced-colors:border-[CanvasText] forced-colors:group-aria-expanded:border-2 forced-colors:group-aria-expanded:border-[Highlight]'
      )}
    >
      {account.initial}
    </span>
  ) : (
    <User size={APP_RAIL_ICON_SIZE} strokeWidth={APP_RAIL_ICON_STROKE_WIDTH} aria-hidden />
  )

  return (
    <>
      <DropdownMenu
        modal={false}
        open={menuOpen}
        onOpenChange={(open) => {
          if (open) {
            viewAtOpenRef.current = useAppStore.getState().activeView
          }
          setMenuOpen(open)
        }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              {atFoot ? (
                <Button
                  ref={triggerRef}
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={label}
                  data-sidebar-profile=""
                >
                  <ProfileFace className="size-5" />
                </Button>
              ) : (
                <AppRailButton
                  ref={triggerRef}
                  itemId="account"
                  label={label}
                  tile={!account}
                  className={account ? 'group' : undefined}
                  tabStop={tabStop}
                  icon={face}
                />
              )}
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side={atFoot ? 'top' : 'right'} sideOffset={6}>
            <span className="flex max-w-60 items-center gap-1.5">
              <span className="truncate">{account ? account.name : label}</span>
            </span>
          </TooltipContent>
        </Tooltip>
        {hasOpenedMenu ? (
          <React.Suspense fallback={null}>
            <LazyAppRailAccountMenuContent
              account={account}
              placement={placement}
              onRequestSignOut={() => setSignOutOpen(true)}
              triggerRef={triggerRef}
              viewAtOpenRef={viewAtOpenRef}
            />
          </React.Suspense>
        ) : null}
      </DropdownMenu>
      {hasOpenedSignOut ? (
        <React.Suspense fallback={null}>
          <LazyCerudenProfileSignOutConfirmDialog
            open={signOutOpen}
            onOpenChange={setSignOutOpen}
            onConfirm={() => void confirmSignOut()}
            signingOut={signingOut}
            returnFocusTo={signOutReturnTarget}
          />
        </React.Suspense>
      ) : null}
    </>
  )
}
