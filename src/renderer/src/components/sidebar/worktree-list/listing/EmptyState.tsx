import React, { useLayoutEffect, useMemo } from 'react'
import { CircleX, FolderPlus, MessageSquarePlus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { startNewThread } from '@/lib/agent-session/launch/new-thread'
import {
  findProjectWindowRepo,
  openProjectWindowCreateComposer
} from '@/lib/workspace/creation/project-window-create-target'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { everyUserProjectHidden } from '../../../../../../shared/project/catalog/hidden-projects'
import type { ProjectWindowScope } from '../../../../../../shared/sidebar-list/project-window-scope'
import { watchHeldRename } from '../navigation/watch-pending-sidebar-rename'

export function SidebarWorktreeListEmptyState({
  hasFilters,
  onClearFilters,
  projectWindowScope
}: {
  hasFilters: boolean
  onClearFilters: () => void
  projectWindowScope?: ProjectWindowScope
}): React.JSX.Element {
  const t = useTranslate()
  const discoveryCompleted = useAppStoreKey('startupWorktreeRefreshCompleted')
  const repos = useAppStoreKey('repos')
  const rename = useAppStoreKey('pendingRevealWorktree', (request) =>
    request?.beginRename ? request : null
  )
  // A filtered list can replace Retry before any viewport mounts to watch the replayed rename.
  useLayoutEffect(
    () =>
      rename
        ? watchHeldRename(() => appStoreActions.clearPendingRevealWorktreeId(rename))
        : undefined,
    [rename]
  )
  const projectScope = projectWindowScope?.kind === 'project' ? projectWindowScope : null
  const scopedRepo = useMemo(
    () => (projectScope ? findProjectWindowRepo(repos, projectScope) : undefined),
    [projectScope, repos]
  )
  const everyProjectHidden = useMemo(
    () => !projectScope && everyUserProjectHidden(repos),
    [projectScope, repos]
  )
  if (projectWindowScope?.kind === 'pending' || projectWindowScope?.kind === 'tab') {
    return (
      <div
        data-worktree-sidebar-container
        data-contextual-tour-target="workspace-list"
        className="relative min-h-0 flex-1"
      />
    )
  }
  const showMainWindowActions = !hasFilters && !projectScope && !everyProjectHidden
  return (
    <div
      data-worktree-sidebar-container
      tabIndex={-1}
      data-contextual-tour-target="workspace-list"
      className="relative min-h-0 flex-1"
    >
      <div className="worktree-sidebar-scrollbar flex h-full flex-col overflow-y-auto overflow-x-hidden pl-1 pt-px">
        <div className="flex flex-col items-center gap-3 px-4 py-6 text-center text-xs text-muted-foreground">
          {discoveryCompleted && (
            <span>
              {projectScope && !hasFilters && scopedRepo
                ? t('sidebar.projectWindow.emptyWorkspaces', 'No workspaces in {{project}}', {
                    project: scopedRepo.displayName
                  })
                : hasFilters
                  ? t('auto.components.sidebar.WorktreeList.b7acbf038b', 'No workspaces found')
                  : everyProjectHidden
                    ? null
                    : t('sidebar.emptyState.prompt', 'Start a chat or add a project to get going.')}
            </span>
          )}
          {everyProjectHidden && (
            <span>
              {t(
                'sidebar.hiddenProjects.allHidden',
                'Every project is hidden. Show one from Hidden projects below.'
              )}
            </span>
          )}
          {hasFilters ? (
            <Button variant="outline" size="xs" onClick={onClearFilters}>
              <CircleX className="size-3.5" />
              {t('auto.components.sidebar.WorktreeList.370c6a55dd', 'Clear Filters')}
            </Button>
          ) : projectScope ? (
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                openProjectWindowCreateComposer('sidebar')
              }}
            >
              <Plus className="size-3.5" />
              {t('auto.components.sidebar.SidebarHeader.92154beb7e', 'New workspace')}
            </Button>
          ) : showMainWindowActions ? (
            <div className="flex w-full flex-col gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center"
                onClick={() => void startNewThread({ launchSource: 'sidebar' })}
              >
                <MessageSquarePlus className="size-3.5" />
                {t('sidebar.emptyState.newChat', 'New chat')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-center"
                onClick={() => appStoreActions.openModal('add-repo')}
              >
                <FolderPlus className="size-3.5" />
                {t('auto.components.Landing.f9eaa9e12d', 'Add project')}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
