// A diff's document lives in memory, so its saved tab cannot be drawn after a restart. Left in the
// session it stays hidden until the same diff opens again, then returns as a duplicate.

import type { PersistedState } from '../../../shared/ceruden-profiles/persisted-state-types'
import { restoresSavedContentTab } from '../../../shared/workspace-layout/editor-tabs/saved-editor-tab-restore'
import {
  pickNextActiveTabAfterClose,
  pruneGroupLayout
} from '../../../shared/workspace-session/workspace-session-terminal-tab-close'
import type { WorkspaceSessionState } from '../../../shared/workspace-session/workspace-session-state-types'
import { repairRestoredSessions } from './tab-terminal-pane-binding-repair'

function dropFromSession(session: WorkspaceSessionState): WorkspaceSessionState {
  let next = session
  for (const [key, tabs] of Object.entries(session.unifiedTabs ?? {})) {
    const savedPaths = new Set(
      (session.openFilesByWorktree?.[key] ?? []).map((file) => file.filePath)
    )
    const kept = tabs.filter((tab) => restoresSavedContentTab(tab, savedPaths, () => false))
    if (kept.length === tabs.length) {
      continue
    }
    const keptIds = new Set(kept.map((tab) => tab.id))
    const dropped = new Set(tabs.filter((tab) => !keptIds.has(tab.id)).map((tab) => tab.id))
    const groups = (session.tabGroups?.[key] ?? []).flatMap((group) => {
      if (!group.tabOrder.some((id) => dropped.has(id))) {
        return [group]
      }
      const tabOrder = group.tabOrder.filter((id) => !dropped.has(id))
      if (tabOrder.length === 0) {
        return []
      }
      const activeTabId =
        group.activeTabId && !dropped.has(group.activeTabId)
          ? group.activeTabId
          : pickNextActiveTabAfterClose(group, dropped, tabOrder, new Set(tabOrder))
      return [
        {
          ...group,
          tabOrder,
          activeTabId,
          ...(group.recentTabIds
            ? { recentTabIds: group.recentTabIds.filter((id) => !dropped.has(id)) }
            : {})
        }
      ]
    })
    const groupIds = new Set(groups.map((group) => group.id))
    const tabGroupLayouts = { ...next.tabGroupLayouts }
    const layout = pruneGroupLayout(tabGroupLayouts[key], groupIds)
    if (layout) {
      tabGroupLayouts[key] = layout
    } else {
      delete tabGroupLayouts[key]
    }
    const activeGroupIdByWorktree = { ...next.activeGroupIdByWorktree }
    const activeGroupId = groupIds.has(activeGroupIdByWorktree[key] ?? '')
      ? activeGroupIdByWorktree[key]
      : groups[0]?.id
    if (activeGroupId) {
      activeGroupIdByWorktree[key] = activeGroupId
    } else {
      delete activeGroupIdByWorktree[key]
    }
    next = {
      ...next,
      unifiedTabs: { ...next.unifiedTabs, [key]: kept },
      tabGroups: { ...next.tabGroups, [key]: groups },
      tabGroupLayouts,
      activeGroupIdByWorktree
    }
  }
  return next
}

export function dropMemoryOnlyTabsAtLoad(state: PersistedState): PersistedState {
  return repairRestoredSessions(state, dropFromSession)
}
