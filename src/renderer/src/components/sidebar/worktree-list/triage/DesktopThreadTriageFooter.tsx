import { ChevronDown, ChevronRight, RotateCcw, X } from 'lucide-react'
import React, { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { Worktree } from '../../../../../../shared/worktree/types'
import type { DesktopTriageUndoEntry } from '../desktop-thread-triage'
import {
  getDesktopTriageWorktreeId,
  partitionDesktopTriagedRows
} from './desktop-thread-triage-partition'
import { useDesktopThreadTriage } from './use-desktop-thread-triage'

export function useDesktopSidebarTriage(args: {
  markedSectionRows: HostSectionRow[]
  visibleWorktrees: readonly Worktree[]
  repoMap: ReadonlyMap<string, Repo>
  multipleProjects: boolean
}): {
  readonly activeRows: HostSectionRow[]
  readonly onSettleWorktree: (id: string, label?: string) => boolean
  readonly triageFooter: React.ReactNode
} {
  const { markedSectionRows, visibleWorktrees, repoMap, multipleProjects } = args
  const triage = useDesktopThreadTriage()
  const { activeRows, settledWorktrees } = useMemo(
    () =>
      partitionDesktopTriagedRows(markedSectionRows, visibleWorktrees, triage.snapshot.settledIds),
    [markedSectionRows, visibleWorktrees, triage.snapshot.settledIds]
  )
  const triageFooter =
    settledWorktrees.length > 0 || triage.snapshot.undoEntry !== null ? (
      <DesktopThreadTriageFooter
        settledWorktrees={settledWorktrees}
        settledIds={triage.snapshot.settledIds}
        repoMap={repoMap}
        multipleProjects={multipleProjects}
        undoEntry={triage.snapshot.undoEntry}
        onRestore={triage.restore}
        onUndo={triage.undo}
        onDismissUndo={triage.dismissUndo}
      />
    ) : null
  return { activeRows, onSettleWorktree: triage.settle, triageFooter }
}

export const DesktopThreadTriageFooter = React.memo(function DesktopThreadTriageFooter({
  settledWorktrees,
  settledIds,
  repoMap,
  multipleProjects,
  undoEntry,
  onRestore,
  onUndo,
  onDismissUndo
}: {
  settledWorktrees: readonly Worktree[]
  settledIds: ReadonlySet<string>
  repoMap: ReadonlyMap<string, Repo>
  multipleProjects: boolean
  undoEntry: DesktopTriageUndoEntry | null
  onRestore: (id: string) => void
  onUndo: () => void
  onDismissUndo: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(false)

  // Guarantee zero extra DOM nodes when nothing is settled and no undo toast is active.
  if (settledWorktrees.length === 0 && undoEntry === null) {
    return null
  }

  const settledHeading = t('components.sidebar.triage.settledCount', 'Settled ({{count}})', {
    count: settledWorktrees.length
  })
  const restoreLabel = t('components.sidebar.triage.restore', 'Restore')
  const undoLabel = t('components.sidebar.triage.undo', 'Undo')
  const dismissLabel = t('components.sidebar.triage.dismissUndo', 'Dismiss')
  const undoMessage = undoEntry?.label
    ? t('components.sidebar.triage.settledNamed', 'Settled {{label}}', { label: undoEntry.label })
    : t('components.sidebar.triage.settledToast', 'Settled thread')

  return (
    <div
      data-desktop-triage-footer=""
      className="shrink-0 border-t border-worktree-sidebar-border bg-worktree-sidebar"
    >
      {settledWorktrees.length > 0 ? (
        <section aria-label={settledHeading} data-desktop-triage-settled-section="">
          <button
            type="button"
            data-desktop-triage-settled-toggle=""
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-2xs font-medium text-muted-foreground transition-colors hover:bg-worktree-sidebar-accent hover:text-worktree-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset"
          >
            {expanded ? (
              <ChevronDown aria-hidden="true" className="size-3.5 shrink-0" />
            ) : (
              <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
            )}
            <span className="min-w-0 flex-1 truncate">{settledHeading}</span>
          </button>
          {expanded ? (
            <ul
              data-desktop-triage-settled-list=""
              className="scrollbar-sleek max-h-44 space-y-0.5 overflow-y-auto px-1.5 pb-1.5"
            >
              {settledWorktrees.map((worktree) => {
                const hostIdentity = getDesktopTriageWorktreeId(worktree)
                const triageId = settledIds.has(hostIdentity) ? hostIdentity : worktree.id
                const title = worktree.displayName || worktree.branch || worktree.id
                const repoName = multipleProjects
                  ? repoMap.get(worktree.repoId)?.displayName
                  : undefined
                return (
                  <li
                    key={hostIdentity}
                    data-desktop-triage-settled-item={worktree.id}
                    className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-worktree-sidebar-accent/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-foreground/80">{title}</p>
                      {repoName ? (
                        <p className="truncate text-2xs text-muted-foreground">{repoName}</p>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      data-desktop-triage-restore={worktree.id}
                      aria-label={t('components.sidebar.triage.restoreNamed', 'Restore {{label}}', {
                        label: title
                      })}
                      onClick={() => onRestore(triageId)}
                    >
                      <RotateCcw className="size-3" />
                      <span>{restoreLabel}</span>
                    </Button>
                  </li>
                )
              })}
            </ul>
          ) : null}
        </section>
      ) : null}

      {undoEntry !== null ? (
        <div
          role="status"
          aria-live="polite"
          data-desktop-triage-undo-toast=""
          className="flex items-center gap-1.5 border-t border-worktree-sidebar-border bg-card px-2.5 py-1.5 text-xs text-card-foreground"
        >
          <span className="min-w-0 flex-1 truncate">{undoMessage}</span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            data-desktop-triage-undo-button=""
            onClick={onUndo}
          >
            {undoLabel}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={dismissLabel}
            title={dismissLabel}
            onClick={onDismissUndo}
          >
            <X className="size-3" />
          </Button>
        </div>
      ) : null}
    </div>
  )
})
