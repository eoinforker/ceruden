// Picks the front tab of each group for a paired server's last-seen layout.

import type { DesktopLayoutView } from '../../../shared/workspace-layout/persistence/workspace-layout-beside'
import type { PublishedWorkspaceLayout } from '../../../shared/workspace-layout/published-layout/workspace-layout-published'

export type ShownTabsView = {
  readonly groups: DesktopLayoutView['groups'][string]
  readonly activeGroupId: string | null
  readonly activeTab: PublishedWorkspaceLayout['tabs'][number] | undefined
}

/** `savedShownTabIds` lists the tabs this desktop last showed, the focused group's first. */
export function shownTabsView(
  layout: Pick<PublishedWorkspaceLayout, 'tabs' | 'groups'>,
  savedShownTabIds: readonly string[] = []
): ShownTabsView {
  const knownTabIds = new Set(layout.tabs.map((tab) => tab.id))
  const shownTabIds = savedShownTabIds.filter((id) => knownTabIds.has(id))
  const frontTabOf = (tabIds: readonly string[]): string | null =>
    shownTabIds.find((id) => tabIds.includes(id)) ??
    tabIds.find((id) => knownTabIds.has(id)) ??
    null
  const groups: DesktopLayoutView['groups'][string] = {}
  for (const group of layout.groups) {
    const frontTabId = frontTabOf(group.tabIds)
    groups[group.id] = { activeTabId: frontTabId, recentTabIds: frontTabId ? [frontTabId] : [] }
  }
  const focusedTabId = shownTabIds[0]
  const activeGroup =
    layout.groups.find((group) => focusedTabId && group.tabIds.includes(focusedTabId)) ??
    layout.groups[0]
  const activeTabId = (activeGroup && frontTabOf(activeGroup.tabIds)) ?? layout.tabs[0]?.id
  return {
    groups,
    activeGroupId: activeGroup?.id ?? null,
    activeTab: layout.tabs.find((tab) => tab.id === activeTabId)
  }
}
