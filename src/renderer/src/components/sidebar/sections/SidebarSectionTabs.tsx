import React from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { preloadSidebarActivityList } from '@/components/activity/sidebar/sidebar-activity-list-preload'
import { useTranslate } from '@/i18n/use-translate'
import {
  allowedSidebarBody,
  selectSidebarSectionShown,
  selectSidebarTabsShown
} from '@/lib/sidebar-sections'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { SidebarHeaderActions } from '../chrome/sidebar-header-actions'
import { SidebarSectionHeader } from '../SidebarSectionHeader'
import { SidebarSectionsCard } from './SidebarSectionsCard'

/** Threads beside Projects, above the list; absent when only one of them is on. */
export function SidebarSectionTabs({
  badgeTarget,
  optionsTarget,
  onMenuOpenChange
}: {
  badgeTarget: React.Ref<HTMLSpanElement>
  optionsTarget: React.Ref<HTMLDivElement>
  onMenuOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const body = useAppStoreKey('sidebarBody')
  const tabsShown = useAppStoreFields(
    ['settings', 'appRailIntroStage', 'cerudenProfileAuthStatus'],
    selectSidebarTabsShown
  )
  const projectsShown = useAppStoreFields(['settings', 'appRailIntroStage'], (s) =>
    selectSidebarSectionShown(s, 'projects')
  )
  const allowedBody = useAppStoreFields(
    ['settings', 'appRailIntroStage', 'cerudenProfileAuthStatus', 'sidebarBody'],
    (s) => allowedSidebarBody(s, s.sidebarBody)
  )
  // A section can be turned off while its list is the one showing.
  React.useEffect(() => {
    if (allowedBody !== body) {
      appStoreActions.setSidebarBody(allowedBody)
    }
  }, [allowedBody, body])

  return (
    <>
      {tabsShown ? (
        <div className="flex shrink-0 items-center px-2 pt-1" data-sidebar-section-tabs="">
          <ToggleGroup
            type="single"
            variant="segmented-card"
            size="xs"
            className="min-w-0 flex-1"
            aria-label={t('sidebar.sections.tabsLabel', 'Sidebar list')}
            value={body}
            onValueChange={(value) => {
              if (value === 'agents' || value === 'workspaces') {
                appStoreActions.setSidebarBody(value)
              }
            }}
          >
            <ToggleGroupItem
              value="agents"
              className="w-full"
              onPointerEnter={preloadSidebarActivityList}
              onFocus={preloadSidebarActivityList}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="truncate">{t('sidebar.sections.threads', 'Threads')}</span>
                <span
                  ref={badgeTarget}
                  className="inline-flex shrink-0 items-center empty:hidden"
                />
              </span>
            </ToggleGroupItem>
            <ToggleGroupItem value="workspaces" className="w-full">
              <span className="truncate">
                {projectsShown
                  ? t('dashboard.sidebar.projects', 'Projects')
                  : t('sidebar.sections.bots', 'Bots')}
              </span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      ) : null}
      {tabsShown && body === 'agents' ? (
        <SidebarSectionHeader
          title={t('sidebar.sections.threads', 'Threads')}
          sectionId="threads"
          actions={
            <SidebarHeaderActions
              agentsViewActive
              activityOptionsTarget={optionsTarget}
              onWorkspaceBoardMenuOpenChange={onMenuOpenChange}
            />
          }
        />
      ) : null}
      <SidebarSectionsCard />
    </>
  )
}
