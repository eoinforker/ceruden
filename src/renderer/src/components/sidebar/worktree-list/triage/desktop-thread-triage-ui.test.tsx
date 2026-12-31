// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import * as activityStatus from '../../workspace-card/activity/use-worktree-activity-status'
import { desktopThreadTriageStore } from '../desktop-thread-triage'
import { DesktopThreadTriageFooter } from './DesktopThreadTriageFooter'
import { DesktopWorktreeSettleButton } from './DesktopWorktreeSettleButton'
import {
  getDesktopTriageWorktreeId,
  partitionDesktopTriagedRows
} from './desktop-thread-triage-partition'
import { isTriageUndoShortcutEvent, useDesktopThreadTriage } from './use-desktop-thread-triage'

vi.mock('@/store', async () => {
  const { create } = await import('zustand')
  return { useAppStore: create(() => ({ tick: 0 })) }
})

function makeWorktree(id: string, displayName: string): Worktree {
  return {
    id,
    repoId: 'repo-1',
    path: `/tmp/${id}`,
    head: 'abc1234',
    branch: displayName,
    isBare: false,
    isMainWorktree: false,
    displayName,
    comment: '',
    linkedIssue: null,
    linkedLinearIssue: null,
    linkedPR: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1
  }
}

const REPO: Repo = {
  id: 'repo-1',
  path: '/tmp/repo-1',
  displayName: 'ceruden',
  badgeColor: '#0c3723',
  addedAt: 1
}

afterEach(() => {
  cleanup()
  desktopThreadTriageStore.clear()
  vi.restoreAllMocks()
})

describe('desktop thread triage UI & partitioning', () => {
  it('fast-paths row partitioning with exact reference equality when settledIds is empty', () => {
    const wt = makeWorktree('wt-1', 'feat/ui')
    const rows: HostSectionRow[] = [
      {
        type: 'item',
        rowKey: 'row-1',
        sectionKey: 'repo:repo-1',
        worktree: wt,
        repo: REPO,
        depth: 0,
        groupDepth: 0,
        isLastLineageChild: true,
        lineageChildCount: 0
      }
    ]
    const result = partitionDesktopTriagedRows(rows, [wt], new Set())
    expect(result.activeRows).toBe(rows)
    expect(result.settledWorktrees).toEqual([])
  })

  it('partitions settled rows out of activeRows and prunes empty section headers', () => {
    const wt1 = makeWorktree('wt-1', 'feat/a')
    const wt2 = makeWorktree('wt-2', 'feat/b')
    const rows: HostSectionRow[] = [
      {
        type: 'header',
        key: 'repo:repo-1',
        label: 'ceruden',
        count: 1,
        icon: { kind: 'project' },
        repo: REPO
      },
      {
        type: 'item',
        rowKey: 'row-1',
        sectionKey: 'repo:repo-1',
        worktree: wt1,
        repo: REPO,
        depth: 0,
        groupDepth: 0,
        isLastLineageChild: true,
        lineageChildCount: 0
      },
      {
        type: 'header',
        key: 'repo:repo-2',
        label: 'other',
        count: 1,
        icon: { kind: 'project' },
        repo: { ...REPO, id: 'repo-2', displayName: 'other' }
      },
      {
        type: 'item',
        rowKey: 'row-2',
        sectionKey: 'repo:repo-2',
        worktree: wt2,
        repo: REPO,
        depth: 0,
        groupDepth: 0,
        isLastLineageChild: true,
        lineageChildCount: 0
      }
    ]
    const settledIds = new Set([getDesktopTriageWorktreeId(wt1)])
    const result = partitionDesktopTriagedRows(rows, [wt1, wt2], settledIds)
    expect(result.settledWorktrees).toEqual([wt1])
    expect(
      result.activeRows.map((row) => (row.type === 'item' ? row.worktree.id : row.key))
    ).toEqual(['repo:repo-2', 'wt-2'])
  })

  it('renders zero extra DOM nodes when nothing is settled and no undo toast is active', () => {
    const { container } = render(
      <DesktopThreadTriageFooter
        settledWorktrees={[]}
        settledIds={new Set()}
        repoMap={new Map([['repo-1', REPO]])}
        multipleProjects={false}
        undoEntry={null}
        onRestore={vi.fn()}
        onUndo={vi.fn()}
        onDismissUndo={vi.fn()}
      />
    )
    expect(container.innerHTML).toBe('')
  })

  it('renders collapsible Settled (N) section, Restore button, and 5s Undo toast', () => {
    const wt = makeWorktree('wt-1', 'feat/polish')
    const triageId = getDesktopTriageWorktreeId(wt)
    const onRestore = vi.fn()
    const onUndo = vi.fn()
    const onDismissUndo = vi.fn()
    render(
      <DesktopThreadTriageFooter
        settledWorktrees={[wt]}
        settledIds={new Set([triageId])}
        repoMap={new Map([['repo-1', REPO]])}
        multipleProjects={false}
        undoEntry={{ id: triageId, label: 'feat/polish', settledAt: 1, expiresAt: 5_001 }}
        onRestore={onRestore}
        onUndo={onUndo}
        onDismissUndo={onDismissUndo}
      />
    )

    const toggle = screen.getByRole('button', { name: 'Settled (1)' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Restore feat/polish' })).toBeNull()

    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Restore feat/polish' }))
    expect(onRestore).toHaveBeenCalledWith(triageId)

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
  })

  it('undoes settled thread on Cmd/Ctrl+Z outside editable inputs and ignores editable inputs', () => {
    const input = document.createElement('input')
    document.body.append(input)

    expect(
      isTriageUndoShortcutEvent(
        {
          key: 'z',
          metaKey: true,
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
          defaultPrevented: false,
          isComposing: false,
          target: input
        },
        'darwin'
      )
    ).toBe(false)

    expect(
      isTriageUndoShortcutEvent(
        {
          key: 'z',
          metaKey: true,
          ctrlKey: false,
          shiftKey: false,
          altKey: false,
          defaultPrevented: false,
          isComposing: false,
          target: document.body
        },
        'darwin'
      )
    ).toBe(true)

    const { result } = renderHook(() => useDesktopThreadTriage())
    act(() => {
      result.current.settle('wt-undo', 'feat/undo')
    })
    expect(result.current.snapshot.settledIds.has('wt-undo')).toBe(true)

    // Cmd/Ctrl+Z inside an input must NOT undo triage.
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, metaKey: false, bubbles: true })
      )
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'z', metaKey: true, ctrlKey: false, bubbles: true })
      )
    })
    expect(result.current.snapshot.settledIds.has('wt-undo')).toBe(true)

    // Matching platform primary modifier on document.body DOES undo triage.
    const isMac = navigator.userAgent.includes('Mac')
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          metaKey: isMac,
          ctrlKey: !isMac,
          bubbles: true,
          cancelable: true
        })
      )
    })
    expect(result.current.snapshot.settledIds.has('wt-undo')).toBe(false)
    input.remove()
  })

  it('shows Settle action on non-working rows and hides it while a row is working', () => {
    const onSettle = vi.fn()
    let currentStatus: 'done' | 'working' | 'monitoring' = 'done'
    vi.spyOn(activityStatus, 'useWorktreeActivityStatus').mockImplementation(() =>
      useAppStore(() => currentStatus)
    )

    const { container } = render(
      <DesktopWorktreeSettleButton
        worktreeId="wt-1"
        triageId="local|wt-1"
        hostId="local"
        label="feat/polish"
        onSettle={onSettle}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Settle feat/polish' }))
    expect(onSettle).toHaveBeenCalledWith('local|wt-1', 'feat/polish')

    act(() => {
      currentStatus = 'working'
      useAppStore.setState({ tick: 1 } as never)
    })
    expect(container.innerHTML).toBe('')

    act(() => {
      currentStatus = 'monitoring'
      useAppStore.setState({ tick: 2 } as never)
    })
    expect(container.innerHTML).toBe('')
  })
})
