import { expect, it } from 'vitest'
import type { PersistedState } from '../../../shared/ceruden-profiles/persisted-state-types'
import { dropMemoryOnlyTabsAtLoad } from './memory-only-tab-drop-at-load'

const tab = (id: string, groupId: string, contentType: string, entityId = id) => ({
  id,
  groupId,
  contentType,
  entityId
})

it('drops saved diff tabs and the split they held, and keeps every tab that can come back', () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the drop reads only these session fields.
  const state = {
    repos: [],
    workspaceSession: {
      openFilesByWorktree: { w: [{ filePath: '/w/conflicted.ts' }] },
      unifiedTabs: {
        w: [
          tab('terminal', 'left', 'terminal'),
          tab('chat', 'left', 'agent-session'),
          tab('file-diff', 'left', 'diff'),
          tab('conflicted', 'left', 'diff', '/w/conflicted.ts'),
          tab('all-changes', 'right', 'diff')
        ]
      },
      tabGroups: {
        w: [
          {
            id: 'left',
            worktreeId: 'w',
            activeTabId: 'file-diff',
            tabOrder: ['terminal', 'chat', 'file-diff', 'conflicted'],
            recentTabIds: ['terminal', 'chat', 'file-diff']
          },
          { id: 'right', worktreeId: 'w', activeTabId: 'all-changes', tabOrder: ['all-changes'] }
        ]
      },
      tabGroupLayouts: {
        w: {
          type: 'split',
          direction: 'horizontal',
          first: { type: 'leaf', groupId: 'left' },
          second: { type: 'leaf', groupId: 'right' }
        }
      },
      activeGroupIdByWorktree: { w: 'right' }
    }
  } as unknown as PersistedState

  const { workspaceSession: loaded } = dropMemoryOnlyTabsAtLoad(state)

  expect(loaded.unifiedTabs?.w.map((entry) => entry.id)).toEqual(['terminal', 'chat', 'conflicted'])
  expect(loaded.tabGroups?.w).toEqual([
    {
      id: 'left',
      worktreeId: 'w',
      activeTabId: 'chat',
      tabOrder: ['terminal', 'chat', 'conflicted'],
      recentTabIds: ['terminal', 'chat']
    }
  ])
  expect(loaded.tabGroupLayouts?.w).toEqual({ type: 'leaf', groupId: 'left' })
  expect(loaded.activeGroupIdByWorktree?.w).toBe('left')
  expect(dropMemoryOnlyTabsAtLoad({ ...state, workspaceSession: loaded }).workspaceSession).toBe(
    loaded
  )
})
