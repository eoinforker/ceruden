import type React from 'react'
import { useMemo, useState } from 'react'
import { BookMarked, Check, ChevronDown, ChevronRight, X } from 'lucide-react'
import { toast } from 'sonner'
import { getTerminalFileContext } from '@/components/terminal-pane/host-files/terminal-file-path-mapping'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  approveDesignMemoryProposal,
  distillDesignMemoryProposals,
  extractSignalsFromCommentThreads,
  extractSignalsFromCritiqueState,
  extractSignalsFromStudioEdits,
  formatApprovedRulesMarkdown,
  type CommentThread,
  type CritiqueState,
  type DesignMemoryProposal,
  type ManualEditPatch
} from '../../../../shared/studio'
import { getCerudenStudioApi } from './ceruden-bridge-api'
import { copyStudioText } from './studio-screenshot'

export type StudioDesignMemoryCardProps = {
  patches: readonly ManualEditPatch[]
  critiqueState: CritiqueState
  threads: readonly CommentThread[]
}

/** Shows distilled design-rule proposals requiring explicit 1-click user approval (never auto-written). */
export function StudioDesignMemoryCard({
  patches,
  critiqueState,
  threads
}: StudioDesignMemoryCardProps): React.JSX.Element | null {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const activeWorktree = useActiveWorktree()
  const [expanded, setExpanded] = useState(true)
  const [approvedIds, setApprovedIds] = useState<string[]>([])
  const [dismissedIds, setDismissedIds] = useState<string[]>([])
  const [busyId, setBusyId] = useState<string | null>(null)

  const proposals = useMemo<DesignMemoryProposal[]>(() => {
    const signals = [
      ...extractSignalsFromStudioEdits(patches),
      ...extractSignalsFromCritiqueState(critiqueState),
      ...extractSignalsFromCommentThreads(threads)
    ]
    return distillDesignMemoryProposals(signals, { targetFile: 'DESIGN.md' }).filter(
      (item) => !dismissedIds.includes(item.id)
    )
  }, [critiqueState, dismissedIds, patches, threads])

  const pendingProposals = proposals.filter((item) => !approvedIds.includes(item.id))

  if (proposals.length === 0) {
    return null
  }

  const isLocalWorkspace = (() => {
    if (!activeWorktree?.path) {
      return false
    }
    const context = getTerminalFileContext(activeWorktree.id, activeWorktree.path)
    return context.sourceHostResolved && context.target.kind === 'local' && !context.connectionId
  })()

  const handleApprove = async (proposal: DesignMemoryProposal): Promise<void> => {
    if (busyId) {
      return
    }
    setBusyId(proposal.id)
    await runWithCleanup(
      async () => {
        const updated = approveDesignMemoryProposal([proposal], proposal.id)
        const markdown = formatApprovedRulesMarkdown(updated, proposal.targetFile)
        const studioApi = getCerudenStudioApi()

        if (studioApi?.saveDesignRules && isLocalWorkspace && activeWorktree?.path) {
          const res = await studioApi
            .saveDesignRules({
              workspacePath: activeWorktree.path,
              rulesMarkdown: markdown
            })
            .catch(() => null)
          if (res && res.bytesWritten > 0) {
            if (mountedRef.current) {
              setApprovedIds((prev) => [...prev, proposal.id])
            }
            toast.success(
              t('ceruden.studio.memory.written', 'Approved to {{file}}', {
                file: proposal.targetFile
              }),
              { description: res.path }
            )
            return
          }
        }

        const copied = await copyStudioText(markdown)
        if (mountedRef.current) {
          setApprovedIds((prev) => [...prev, proposal.id])
        }
        toast.success(
          copied
            ? t('ceruden.studio.memory.copiedRule', 'Rule approved & copied for {{file}}', {
                file: proposal.targetFile
              })
            : t('ceruden.studio.memory.approvedLocal', 'Rule approved for {{file}}', {
                file: proposal.targetFile
              })
        )
      },
      () => {
        if (mountedRef.current) {
          setBusyId(null)
        }
      }
    )
  }

  return (
    <section
      className="shrink-0 border-t border-border bg-card"
      aria-label={t('ceruden.studio.memory.sectionAria', 'Design memory proposals')}
    >
      <div className="px-3 py-2">
        <button
          type="button"
          className="studio-section-trigger"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          <span className="inline-flex items-center gap-1.5">
            <BookMarked className="size-3.5" />
            <span>{t('ceruden.studio.memory.heading', 'Design Memory')}</span>
            {pendingProposals.length > 0 ? (
              <Badge variant="compactOutline">{pendingProposals.length}</Badge>
            ) : null}
          </span>
          {expanded ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        </button>
      </div>

      {expanded ? (
        <div className="flex flex-col gap-2 border-t border-border px-3 py-2">
          {proposals.map((proposal) => {
            const isApproved = approvedIds.includes(proposal.id)
            return (
              <div
                key={proposal.id}
                className="flex flex-col gap-1.5 rounded-md border border-border bg-background p-2"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-2xs font-semibold text-foreground">
                    {proposal.title}
                  </span>
                  <Badge variant="compactSubtle">
                    {t('ceruden.studio.memory.seenCount', 'Seen {{count}}×', {
                      count: proposal.evidenceCount
                    })}
                  </Badge>
                </div>
                <p className="text-2xs leading-snug text-muted-foreground">{proposal.ruleText}</p>
                <div className="flex items-center gap-1 pt-0.5">
                  <Button
                    type="button"
                    variant={isApproved ? 'outline' : 'default'}
                    size="xs"
                    className="flex-1"
                    disabled={isApproved || busyId === proposal.id}
                    onClick={() => void handleApprove(proposal)}
                  >
                    <Check />
                    <span>
                      {isApproved
                        ? t('ceruden.studio.memory.approved', 'Approved')
                        : t('ceruden.studio.memory.approveBtn', 'Approve to DESIGN.md')}
                    </span>
                  </Button>
                  {!isApproved ? (
                    <Button
                      type="button"
                      variant="ghost-muted"
                      size="icon-xs"
                      aria-label={t('ceruden.studio.memory.dismiss', 'Dismiss proposal')}
                      onClick={() => setDismissedIds((prev) => [...prev, proposal.id])}
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}
    </section>
  )
}
