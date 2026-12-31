import type React from 'react'
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  PanelLeftOpen,
  Rows2,
  Space,
  WrapText,
  type LucideIcon
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAppStore } from '@/store'
import { editorViewTab } from '@/store/slices/editor/tabs/editor-view-placement'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { DiffComment } from '../../../../../../shared/file-review/diff-comment-types'
import type { DiffCommentOwner } from '@/store/slices/diff-comments/diff-comment-owner'
import { DiffNotesSendMenu } from '../../diff/review/DiffNotesSendMenu'
import { SendNotesSlot } from '../../review-note-delivery/SendNotesButton'

function changedFilesSummary(
  count: number,
  baseRef: string | null,
  compareRef: string | null,
  t: Translate = translate
): string {
  if (baseRef !== null) {
    return t(
      'auto.components.editor.CombinedDiffViewer.changedFilesVs',
      '{{count}} changed files vs {{baseRef}}',
      { count, baseRef, defaultValue_one: '{{count}} changed file vs {{baseRef}}' }
    )
  }
  if (compareRef !== null) {
    return t(
      'auto.components.editor.CombinedDiffViewer.changedFilesIn',
      '{{count}} changed files in {{compareRef}}',
      { count, compareRef, defaultValue_one: '{{count}} changed file in {{compareRef}}' }
    )
  }
  return t('auto.components.editor.CombinedDiffViewer.changedFiles', '{{count}} changed files', {
    count,
    defaultValue_one: '{{count}} changed file'
  })
}

/** An icon alone beside a chat, with its words once the pane has room. */
function ToolbarButton({
  icon: Icon,
  label,
  onClick,
  pressed
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  pressed?: boolean
}): React.JSX.Element {
  return (
    <Button
      type="button"
      variant={pressed ? 'secondary' : 'ghost-muted'}
      size="xs"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon className="size-3.5" />
      <span className="hidden @2xl/diff-toolbar:inline">{label}</span>
    </Button>
  )
}

export function CombinedDiffToolbar({
  activeGroupId,
  allSectionsCollapsed,
  branchCompare,
  commitCompare,
  commentOwner,
  diffCommentsForWorktree,
  diffShowWhitespace,
  diffWordWrap,
  file,
  viewStateScopeId,
  fileTreeCollapsed,
  isAllMode,
  isBranchMode,
  isCommitMode,
  onOpenAlternateDiff,
  onShowFileTree,
  sectionCount,
  setAllSectionsCollapsed,
  sideBySide,
  toggleDiffShowWhitespace,
  toggleDiffWordWrap,
  toggleSideBySide
}: {
  activeGroupId: string | undefined
  allSectionsCollapsed: boolean
  branchCompare: NonNullable<OpenFile['branchCompare']> | null
  commitCompare: NonNullable<OpenFile['commitCompare']> | null
  commentOwner: DiffCommentOwner | null
  diffCommentsForWorktree: DiffComment[]
  diffShowWhitespace: boolean | undefined
  diffWordWrap: boolean | undefined
  file: OpenFile
  viewStateScopeId?: string
  fileTreeCollapsed: boolean
  isAllMode: boolean
  isBranchMode: boolean
  isCommitMode: boolean
  onOpenAlternateDiff: () => void
  onShowFileTree: () => void
  sectionCount: number
  setAllSectionsCollapsed: (collapsed: boolean) => void
  sideBySide: boolean
  toggleDiffShowWhitespace: () => void
  toggleDiffWordWrap: () => void
  toggleSideBySide: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const openRequestTabId = useAppStore((s) => editorViewTab(s, file.id, viewStateScopeId)?.id)
  const hasSections = sectionCount > 0
  const summary = changedFilesSummary(
    sectionCount,
    (isAllMode || isBranchMode) && branchCompare ? branchCompare.baseRef : null,
    isCommitMode && commitCompare ? commitCompare.compareRef : null,
    t
  )
  const collapseLabel = allSectionsCollapsed
    ? t('auto.components.editor.CombinedDiffViewer.19c45cfdc0', 'Expand All')
    : t('auto.components.editor.CombinedDiffViewer.ea08dae15b', 'Collapse All')
  const layoutLabel = sideBySide
    ? t('auto.components.editor.CombinedDiffViewer.f786fd54e1', 'Inline')
    : t('auto.components.editor.CombinedDiffViewer.ec5053c7f5', 'Side by Side')
  const wrapLabel =
    diffWordWrap === true
      ? t('auto.components.editor.CombinedDiffViewer.a4420ca1f7', 'Wrap On')
      : t('auto.components.editor.CombinedDiffViewer.dde325ddfe', 'Wrap Off')
  const whitespaceLabel =
    diffShowWhitespace === true
      ? t('auto.components.editor.CombinedDiffViewer.2e91bc89d1', 'Whitespace On')
      : t('auto.components.editor.CombinedDiffViewer.2bf19c54ad', 'Whitespace Off')
  const CollapseIcon = allSectionsCollapsed ? ChevronsUpDown : ChevronsDownUp
  const LayoutIcon = sideBySide ? Rows2 : Columns2
  return (
    <div
      className={cn(
        '@container/diff-toolbar shrink-0 items-center justify-between gap-3 border-b border-border bg-background/50 px-3 py-1.5',
        hasSections ? 'flex' : 'hidden has-[[data-send-notes-slot]_button]:flex'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {hasSections && fileTreeCollapsed && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t(
                  'auto.components.editor.CombinedDiffViewer.b6c3b84476',
                  'Show file tree'
                )}
                onClick={onShowFileTree}
              >
                <PanelLeftOpen className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              {t('auto.components.editor.CombinedDiffViewer.b6c3b84476', 'Show file tree')}
            </TooltipContent>
          </Tooltip>
        )}
        <span className="min-w-0 truncate text-xs text-muted-foreground" title={summary}>
          {summary}
        </span>
        <SendNotesSlot className="ml-1">
          <DiffNotesSendMenu
            owner={commentOwner}
            worktreeId={file.worktreeId}
            groupId={activeGroupId ?? file.worktreeId}
            comments={diffCommentsForWorktree}
            align="start"
            batch={{ flush: hasSections }}
            openRequestTabId={openRequestTabId}
          />
        </SendNotesSlot>
      </div>
      <div className={hasSections ? 'flex shrink-0 items-center gap-1' : 'hidden'}>
        {file.combinedAlternate && (
          <button
            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            onClick={onOpenAlternateDiff}
          >
            {file.combinedAlternate.source === 'combined-branch'
              ? t('auto.components.editor.CombinedDiffViewer.3d909843bb', 'Open Branch Diff')
              : t('auto.components.editor.CombinedDiffViewer.982d14bfa5', 'Open All Changes')}
          </button>
        )}
        <ToolbarButton
          icon={CollapseIcon}
          label={collapseLabel}
          onClick={() => setAllSectionsCollapsed(!allSectionsCollapsed)}
        />
        <ToolbarButton icon={LayoutIcon} label={layoutLabel} onClick={toggleSideBySide} />
        <ToolbarButton
          icon={WrapText}
          label={wrapLabel}
          onClick={toggleDiffWordWrap}
          pressed={diffWordWrap === true}
        />
        <ToolbarButton
          icon={Space}
          label={whitespaceLabel}
          onClick={toggleDiffShowWhitespace}
          pressed={diffShowWhitespace === true}
        />
      </div>
    </div>
  )
}
