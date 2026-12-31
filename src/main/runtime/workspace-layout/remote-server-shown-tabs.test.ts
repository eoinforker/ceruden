import { describe, expect, it } from 'vitest'
import type { PublishedTab } from '../../../shared/workspace-layout/published-layout/workspace-layout-published'
import { applyOverlayPatchToEntry, mergeOverlayEntry } from './remote-server-desktop-overlay-mutate'
import { parsePersistedOverlayFile } from './remote-server-desktop-overlay-parse'
import { shownTabsView } from './remote-server-shown-tabs'

const tab = (id: string): PublishedTab => ({
  id,
  kind: 'terminal',
  entityId: id,
  executionHostId: 'local',
  createdAt: 1,
  customTitle: null,
  color: null
})

const layout = {
  tabs: ['a', 'b', 'c', 'd'].map(tab),
  groups: [
    { id: 'left', tabIds: ['a', 'b'] },
    { id: 'right', tabIds: ['c', 'd'] }
  ]
}

describe('tabs shown on a paired server', () => {
  it('reopens on the last shown tabs after the overlay is saved and read back', () => {
    const entry = { draftsInitialized: false, byWindow: {} }
    applyOverlayPatchToEntry(entry, 'old-window', { shownTabsSet: { ws: ['a'] } })
    applyOverlayPatchToEntry(entry, 'window', { shownTabsSet: { ws: ['d', 'b'] } })
    const saved = JSON.parse(JSON.stringify({ version: 1, servers: { env: entry } }))
    const reread = parsePersistedOverlayFile(saved).get('env')!
    const view = shownTabsView(layout, mergeOverlayEntry(reread)?.shownTabsByWorktree?.ws)
    expect(view.activeGroupId).toBe('right')
    expect(view.activeTab?.id).toBe('d')
    expect(view.groups.left?.activeTabId).toBe('b')
  })

  it('falls back to the first tab when the saved ones were closed on the server', () => {
    const view = shownTabsView(layout, ['closed'])
    expect(view.activeGroupId).toBe('left')
    expect(view.activeTab?.id).toBe('a')
  })
})
