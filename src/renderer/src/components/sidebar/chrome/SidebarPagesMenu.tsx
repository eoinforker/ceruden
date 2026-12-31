import React from 'react'
import { Check, SlidersHorizontal } from 'lucide-react'
import { AppRailCustomizeRows } from '@/components/app-rail/AppRailCustomizeMenuContent'
import {
  APP_RAIL_DESTINATION_IDS,
  selectShownRailDestinationsKey,
  setRailDestinationShown,
  shownRailDestinationsFromKey
} from '@/components/app-rail/app-rail-destinations'
import type { AppRailCustomizeRow } from '@/components/app-rail/app-rail-menu-focus'
import {
  RailDestinationIcon,
  railDestinationLabel
} from '@/components/app-rail/rail-destination-presentation'
import { ContextMenuContent, ContextMenuItem } from '@/components/ui/context-menu'
import {
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { useAppStoreFields } from '@/store/use-app-store-keys'

/** Every page, shown or not, so a hidden one can come back from where it left. */
function useSidebarPageRows(): AppRailCustomizeRow[] {
  const t = useTranslate()
  const shown = shownRailDestinationsFromKey(
    useAppStoreFields(['settings', 'appRailPreview'], selectShownRailDestinationsKey)
  )
  return APP_RAIL_DESTINATION_IDS.filter((id) => id !== 'plugins' || !isWebClientLocation()).map(
    (id) => ({
      id,
      label: railDestinationLabel(id, t),
      icon: <RailDestinationIcon id={id} size={14} className="size-3.5" />,
      shown: shown.includes(id),
      onToggle: () => setRailDestinationShown(id, !shown.includes(id))
    })
  )
}

export function SidebarPagesContextMenu(): React.JSX.Element {
  return (
    <ContextMenuContent>
      {useSidebarPageRows().map((row) => (
        <ContextMenuItem
          key={row.id}
          role="menuitemcheckbox"
          aria-checked={row.shown}
          onSelect={row.onToggle}
        >
          {row.icon}
          <span className="min-w-0 flex-1 truncate">{row.label}</span>
          <Check
            className={cn('size-3.5 text-muted-foreground', !row.shown && 'invisible')}
            aria-hidden
          />
        </ContextMenuItem>
      ))}
    </ContextMenuContent>
  )
}

export function SidebarPagesSubmenu(): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <SlidersHorizontal className="size-3.5" aria-hidden />
        {t('sidebar.profile.pages', 'Choose pages')}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <AppRailCustomizeRows rows={useSidebarPageRows()} />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
