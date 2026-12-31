import React from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  activateRailDestination,
  selectCurrentRailDestination,
  selectShownRailDestinationsKey,
  shownRailDestinationsFromKey
} from '@/components/app-rail/app-rail-destinations'
import {
  RailDestinationIcon,
  railDestinationLabel
} from '@/components/app-rail/rail-destination-presentation'
import { useTranslate } from '@/i18n/use-translate'
import { SidebarPagesContextMenu } from './SidebarPagesMenu'

function moveFocusAlongRow(event: React.KeyboardEvent<HTMLElement>): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('[data-sidebar-destination]')
  )
  const index = event.target instanceof HTMLElement ? buttons.indexOf(event.target) : -1
  if (step === 0 || index === -1) {
    return
  }
  event.preventDefault()
  buttons[(index + step + buttons.length) % buttons.length]?.focus()
}

/** The app's pages as a quiet row at the list's foot; the rail carries them when it is on. */
export function SidebarDestinations(): React.JSX.Element | null {
  const t = useTranslate()
  const shown = shownRailDestinationsFromKey(
    useAppStoreFields(['settings', 'appRailPreview'], selectShownRailDestinationsKey)
  )
  const current = useAppStoreFields(['activeView'], selectCurrentRailDestination)
  if (shown.length === 0) {
    return null
  }
  return (
    <nav
      aria-label={t('sidebar.destinations.label', 'Pages')}
      className="flex min-w-0 flex-wrap items-center gap-1"
      onKeyDown={moveFocusAlongRow}
    >
      {shown.map((id) => {
        const label = railDestinationLabel(id, t)
        const active = id === current
        return (
          <ContextMenu key={id}>
            <Tooltip>
              <TooltipTrigger asChild>
                <ContextMenuTrigger asChild>
                  <Button
                    type="button"
                    variant={active ? 'secondary' : 'ghost-muted'}
                    size="icon-xs"
                    aria-label={label}
                    aria-current={active ? 'page' : undefined}
                    data-sidebar-destination={id}
                    data-contextual-tour-target={id === 'tasks' ? 'sidebar-tasks' : undefined}
                    onClick={() => activateRailDestination(id)}
                  >
                    <RailDestinationIcon id={id} className="size-3.5" />
                  </Button>
                </ContextMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={4}>
                {label}
              </TooltipContent>
            </Tooltip>
            <SidebarPagesContextMenu />
          </ContextMenu>
        )
      })}
    </nav>
  )
}
