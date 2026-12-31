import React from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { isMainWindow } from '@/lib/workspace/ownership/window-ownership-client'
import { appStoreActions } from '@/store/actions'

export function ChooseSidebarListsMenuItem(): React.JSX.Element | null {
  const t = useTranslate()
  const available = useAppStoreFields(
    ['settings', 'appRailIntroStage'],
    (s) => isMainWindow() && !selectActivityInboxEnabled(s)
  )
  return available ? (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={() => appStoreActions.setSidebarSectionsChooserOpen(true)}>
        {t('sidebar.sections.menuItem', 'Choose sidebar lists')}
      </DropdownMenuItem>
    </>
  ) : null
}
