import React from 'react'
import { MessagesSquare } from 'lucide-react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { selectAppRailVisible } from '@/components/app-rail/app-rail-layout'
import { SidebarDestinations } from '@/components/sidebar/chrome/SidebarDestinations'
import { SidebarSettingsHelpMenu } from '@/components/sidebar/chrome/SidebarSettingsHelpMenu'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { selectSidebarSectionShown } from '@/lib/sidebar-sections'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS } from './composition/status-bar-context-menu-policy'

const LazySidebarAgentsList = lazyWithRetry(
  () => import('@/components/activity/sidebar/SidebarAgentsList'),
  { reloadKey: 'sidebar-agents-list', canRecover: () => false }
)
const noop = (): void => {}

/** The list's own badge without its rows, so the count matches the Threads tab. */
function ThreadsButton(): React.JSX.Element {
  const t = useTranslate()
  const [badgeTarget, setBadgeTarget] = React.useState<HTMLSpanElement | null>(null)
  const label = t('sidebar.sections.threads', 'Threads')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          aria-label={label}
          onClick={() => {
            appStoreActions.setSidebarBody('agents')
            appStoreActions.setSidebarOpen(true)
          }}
        >
          <MessagesSquare className="size-3.5" />
          <span ref={setBadgeTarget} className="inline-flex items-center empty:hidden" />
          <React.Suspense fallback={null}>
            <LazySidebarAgentsList
              active={false}
              visible={false}
              readFilter="all"
              setReadFilter={noop}
              groupBy="none"
              setGroupBy={noop}
              query=""
              setQuery={noop}
              badgeTarget={badgeTarget}
            />
          </React.Suspense>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** The sidebar's foot, kept in the same corner while the sidebar is closed. */
export function ClosedSidebarFoot(): React.JSX.Element | null {
  const open = useAppStoreKey('sidebarOpen')
  const railVisible = useAppStoreFields(['settings', 'appRailIntroStage'], selectAppRailVisible)
  const threadsShown = useAppStoreFields(['settings', 'appRailIntroStage'], (s) =>
    selectSidebarSectionShown(s, 'threads')
  )
  if (open || railVisible || !isMainWindow()) {
    return null
  }
  return (
    <div
      className="-ml-1.5 flex shrink-0 items-center gap-1"
      data-closed-sidebar-foot=""
      {...STATUS_BAR_CONTEXT_MENU_EXEMPT_PROPS}
    >
      {threadsShown ? <ThreadsButton /> : null}
      <SidebarDestinations />
      <SidebarSettingsHelpMenu />
    </div>
  )
}
