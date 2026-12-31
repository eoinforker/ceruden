import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import { selectSidebarSectionShown, selectSidebarTabsShown } from '@/lib/sidebar-sections'

/** What the sidebar draws under its tabs. Popped-out windows ignore the section choice. */
export function useShownSidebarLists(
  windowScoped: boolean,
  body: AppState['sidebarBody']
): { projectsShown: boolean; projectsListed: boolean; headerShown: boolean } {
  const projectsShown = useAppStoreFields(
    ['settings', 'appRailIntroStage'],
    (s) => windowScoped || selectSidebarSectionShown(s, 'projects')
  )
  const tabsShown = useAppStoreFields(
    ['settings', 'appRailIntroStage', 'cerudenProfileAuthStatus'],
    (s) => !windowScoped && selectSidebarTabsShown(s)
  )
  const projectsListed = projectsShown && body !== 'agents'
  // With tabs, the Threads tab already names its list and holds its controls.
  return {
    projectsShown,
    projectsListed,
    headerShown: projectsListed || (body === 'agents' && !tabsShown)
  }
}
