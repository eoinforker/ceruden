import type { AppState } from '@/store/types'
import { selectActivityInboxEnabled } from '@/lib/activity-center-enabled'
import { selectBotsEnabled } from '@/lib/bots-enabled'
import {
  normalizeHiddenSidebarSections,
  type SidebarSectionId
} from '../../../shared/sidebar-list/sections/sidebar-section-choice'

type SettingsState = Pick<AppState, 'settings'> & Partial<Pick<AppState, 'appRailIntroStage'>>

export function selectSidebarSectionShown(state: SettingsState, id: SidebarSectionId): boolean {
  // The rail's inbox replaces Threads, and its menus can't bring a section back.
  if (selectActivityInboxEnabled(state)) {
    return true
  }
  return !normalizeHiddenSidebarSections(state.settings?.sidebarHiddenSections).includes(id)
}

/** The list a sidebar can show for a requested one, given the sections turned off. */
export function allowedSidebarBody(
  state: SettingsState & Pick<AppState, 'cerudenProfileAuthStatus'>,
  body: AppState['sidebarBody']
): AppState['sidebarBody'] {
  // With the rail's inbox on, this body is Activity, which the rail opens.
  if (selectActivityInboxEnabled(state)) {
    return body
  }
  if (body === 'agents') {
    return selectSidebarSectionShown(state, 'threads') ? body : 'workspaces'
  }
  return selectSidebarSectionShown(state, 'projects') || selectSidebarBotsChosen(state)
    ? body
    : 'agents'
}

/** Bots are on and the sidebar lists them. */
export function selectSidebarBotsChosen(
  state: SettingsState & Pick<AppState, 'cerudenProfileAuthStatus'>
): boolean {
  return selectSidebarSectionShown(state, 'bots') && selectBotsEnabled(state)
}

/** Threads and Projects get tabs only when there is something on both sides. */
export function selectSidebarTabsShown(
  state: SettingsState & Pick<AppState, 'cerudenProfileAuthStatus'>
): boolean {
  return (
    !selectActivityInboxEnabled(state) &&
    allowedSidebarBody(state, 'agents') === 'agents' &&
    allowedSidebarBody(state, 'workspaces') === 'workspaces'
  )
}
