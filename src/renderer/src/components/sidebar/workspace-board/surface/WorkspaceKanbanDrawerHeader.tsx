import React from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { RailPageBand, RailPageCount } from '@/components/rail-page/RailPageHeader'
import type { WorkspaceStatusDefinition } from '../../../../../../shared/worktree/types'
import SidebarFilter from '../../worktree-list/controls/SidebarFilter'
import WorkspaceKanbanSearchField from '../search/WorkspaceKanbanSearchField'
import WorkspaceKanbanSettingsMenu from './WorkspaceKanbanSettingsMenu'
import { useTranslate } from '@/i18n/use-translate'

type WorkspaceKanbanDrawerHeaderProps = {
  selectedCount: number
  query: string
  isFiltering: boolean
  isTooLarge: boolean
  matchCount: number
  totalCount: number
  onQueryChange: (query: string) => void
  onClearQuery: () => void
  workspaceStatuses: readonly WorkspaceStatusDefinition[]
  syncTaskStatusFromWorkspaceBoard: boolean
  onSyncTaskStatusFromWorkspaceBoardChange: (enabled: boolean) => void
  onRenameStatus: (statusId: string, label: string) => void
  onChangeStatusColor: (statusId: string, color: string) => void
  onChangeStatusIcon: (statusId: string, icon: string) => void
  onMoveStatus: (statusId: string, direction: -1 | 1) => void
  onRemoveStatus: (statusId: string) => void
  onAddStatus: () => void
  onFilterMenuOpenChange: (open: boolean) => void
  onClose: () => void
}

export default function WorkspaceKanbanDrawerHeader({
  selectedCount,
  query,
  isFiltering,
  isTooLarge,
  matchCount,
  totalCount,
  onQueryChange,
  onClearQuery,
  workspaceStatuses,
  syncTaskStatusFromWorkspaceBoard,
  onSyncTaskStatusFromWorkspaceBoardChange,
  onRenameStatus,
  onChangeStatusColor,
  onChangeStatusIcon,
  onMoveStatus,
  onRemoveStatus,
  onAddStatus,
  onFilterMenuOpenChange,
  onClose
}: WorkspaceKanbanDrawerHeaderProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageBand className="[--rail-page-gutter:24px] pr-[max(24px,calc(var(--window-controls-width,0px)+8px-var(--workspace-board-controls-clearance)))]">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <SheetTitle variant="page">
          {t('auto.components.sidebar.WorkspaceKanbanDrawerHeader.c6a77ab0f4', 'Workspace board')}
        </SheetTitle>
        {selectedCount > 1 ? (
          <RailPageCount
            value={t(
              'auto.components.sidebar.WorkspaceKanbanDrawerHeader.selectedCount',
              '{{count}} selected',
              { count: selectedCount, defaultValue_one: '{{count}} selected' }
            )}
          />
        ) : null}
        <SheetDescription className="sr-only">
          {t(
            'auto.components.sidebar.WorkspaceKanbanDrawerHeader.e1a34450fc',
            'Organize workspaces by status and open workspace cards.'
          )}
        </SheetDescription>
      </div>
      <div className="flex min-w-0 items-center gap-1.5">
        <WorkspaceKanbanSearchField
          query={query}
          isFiltering={isFiltering}
          isTooLarge={isTooLarge}
          matchCount={matchCount}
          totalCount={totalCount}
          onQueryChange={onQueryChange}
          onClear={onClearQuery}
          onClose={onClose}
        />
        <SidebarFilter
          preserveWorkspaceBoardOpen
          triggerSize="icon-toolbar"
          tooltipSide="bottom"
          contentSide="bottom"
          onMenuOpenChange={onFilterMenuOpenChange}
        />
        <WorkspaceKanbanSettingsMenu
          workspaceStatuses={workspaceStatuses}
          syncTaskStatusFromWorkspaceBoard={syncTaskStatusFromWorkspaceBoard}
          onSyncTaskStatusFromWorkspaceBoardChange={onSyncTaskStatusFromWorkspaceBoardChange}
          onRenameStatus={onRenameStatus}
          onChangeStatusColor={onChangeStatusColor}
          onChangeStatusIcon={onChangeStatusIcon}
          onMoveStatus={onMoveStatus}
          onRemoveStatus={onRemoveStatus}
          onAddStatus={onAddStatus}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-toolbar"
              aria-label={t(
                'auto.components.sidebar.WorkspaceKanbanDrawerHeader.f369f5c5a3',
                'Close'
              )}
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {t('auto.components.skills.SkillsPage.closeTooltip', 'Close · Esc')}
          </TooltipContent>
        </Tooltip>
      </div>
    </RailPageBand>
  )
}
