import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import { getWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import type { Worktree } from '../../../../../../shared/worktree/types'

const EMPTY_WORKTREES: readonly Worktree[] = []

export function getDesktopTriageWorktreeId(worktree: Pick<Worktree, 'id' | 'hostId'>): string {
  return getWorktreeHostIdentity(worktree)
}

export function isWorktreeTriagedSettled(
  worktree: Pick<Worktree, 'id' | 'hostId'>,
  settledIds: ReadonlySet<string>
): boolean {
  return settledIds.has(getDesktopTriageWorktreeId(worktree)) || settledIds.has(worktree.id)
}

/**
 * Partition sidebar rows into active rows and settled worktrees.
 * Fast-paths with zero allocations when no worktrees are settled.
 */
export function partitionDesktopTriagedRows(
  sectionRows: HostSectionRow[],
  visibleWorktrees: readonly Worktree[],
  settledIds: ReadonlySet<string>
): {
  readonly activeRows: HostSectionRow[]
  readonly settledWorktrees: readonly Worktree[]
} {
  if (settledIds.size === 0) {
    return { activeRows: sectionRows, settledWorktrees: EMPTY_WORKTREES }
  }

  const settledWorktrees: Worktree[] = []
  const seenSettled = new Set<string>()
  for (const worktree of visibleWorktrees) {
    if (isWorktreeTriagedSettled(worktree, settledIds)) {
      const key = getDesktopTriageWorktreeId(worktree)
      if (!seenSettled.has(key)) {
        seenSettled.add(key)
        settledWorktrees.push(worktree)
      }
    }
  }
  if (settledWorktrees.length === 0) {
    return { activeRows: sectionRows, settledWorktrees: EMPTY_WORKTREES }
  }

  // Drop settled item rows, and prune section headers that only contained settled items.
  const headersWithSettledItems = new Set<string>()
  let currentHeaderKey: string | null = null
  const withoutSettled: HostSectionRow[] = []
  for (const row of sectionRows) {
    if (row.type === 'header') {
      currentHeaderKey = row.key
      withoutSettled.push(row)
      continue
    }
    if (row.type === 'host-header') {
      currentHeaderKey = null
      withoutSettled.push(row)
      continue
    }
    if (row.type === 'item' && isWorktreeTriagedSettled(row.worktree, settledIds)) {
      if (currentHeaderKey !== null) {
        headersWithSettledItems.add(currentHeaderKey)
      }
      continue
    }
    withoutSettled.push(row)
  }

  const pruned: HostSectionRow[] = []
  for (let i = 0; i < withoutSettled.length; i += 1) {
    const row = withoutSettled[i]
    if (row.type === 'header' && headersWithSettledItems.has(row.key)) {
      const next = withoutSettled[i + 1]
      if (!next || next.type === 'header' || next.type === 'host-header') {
        continue
      }
    }
    pruned.push(row)
  }

  const activeRows: HostSectionRow[] = []
  for (let i = 0; i < pruned.length; i += 1) {
    const row = pruned[i]
    if (row.type === 'host-header' && !row.collapsed) {
      const next = pruned[i + 1]
      if (!next || next.type === 'host-header') {
        continue
      }
    }
    activeRows.push(row)
  }

  return { activeRows, settledWorktrees }
}
