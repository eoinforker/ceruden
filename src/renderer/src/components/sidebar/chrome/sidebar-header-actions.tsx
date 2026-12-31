import React, { useCallback, useRef, useState } from 'react'
import { FolderPlus, GitBranchPlus, Plus } from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatOptionalPrimaryShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { useTranslate } from '@/i18n/use-translate'
import { openWorkspaceCreationComposerWithTourHandoff } from '../../contextual-tours/workspace-creation-tour-handoff'
import {
  findProjectWindowRepo,
  openProjectWindowCreateComposer,
  openWorkspaceWindowCreateComposer
} from '@/lib/workspace/creation/project-window-create-target'
import type { AddRepoDialogEntryRequest } from '../project-admission/dialog/add-repo-dialog-types'
import { currentWindowProjectClaim } from '@/lib/workspace/ownership/window-ownership-client'
import { startNewThread } from '@/lib/agent-session/launch/new-thread'
import { AddProjectMenu } from '../project-admission/menu/AddProjectMenu'
import SidebarWorkspaceOptionsMenu from '../worktree-list/controls/SidebarWorkspaceOptionsMenu'
import { SIDEBAR_HEADER_REVEAL_ON_HOVER_CLASS } from '../sidebar-header-reveal'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store'

function AddProjectButton({
  preserveWorkspaceBoardOpen,
  onMenuOpenChange
}: {
  preserveWorkspaceBoardOpen: boolean
  onMenuOpenChange?: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const openModal = appStoreActions.openModal
  const label = t('auto.components.sidebar.SidebarHeader.addProject', 'Add project')
  const handleOpenEntryRequest = useCallback(
    (entryRequest: AddRepoDialogEntryRequest) => {
      openModal('add-repo', { entryRequest })
    },
    [openModal]
  )

  return (
    <AddProjectMenu
      side="bottom"
      align="start"
      tooltipLabel={label}
      tooltipSide="bottom"
      preserveWorkspaceBoardOpen={preserveWorkspaceBoardOpen}
      onOpenChange={onMenuOpenChange}
      onOpenEntryRequest={handleOpenEntryRequest}
    >
      <Button
        variant="ghost-muted"
        size="icon-xs"
        type="button"
        aria-label={label}
        data-workspace-board-preserve-open={preserveWorkspaceBoardOpen ? '' : undefined}
      >
        <FolderPlus className="size-3.5" strokeWidth={2.25} />
      </Button>
    </AddProjectMenu>
  )
}

function NewWorkspaceButton({
  preserveWorkspaceBoardOpen,
  projectScoped = false,
  windowScoped = false
}: {
  preserveWorkspaceBoardOpen: boolean
  projectScoped?: boolean
  windowScoped?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const keybindings = useAppStoreKey('keybindings')
  // Show the primary create shortcut so aliases do not crowd the tooltip.
  const shortcutLabel = formatOptionalPrimaryShortcutLabel('workspace.create', keybindings)
  const label = t('auto.components.sidebar.SidebarHeader.92154beb7e', 'New workspace')

  const handleCreateWorkspace = useCallback(() => {
    if (projectScoped && openProjectWindowCreateComposer('sidebar')) {
      return
    }
    if (windowScoped && openWorkspaceWindowCreateComposer('sidebar')) {
      return
    }
    openWorkspaceCreationComposerWithTourHandoff()
  }, [projectScoped, windowScoped])

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          type="button"
          aria-label={label}
          data-workspace-board-preserve-open={preserveWorkspaceBoardOpen ? '' : undefined}
          data-contextual-tour-target="workspace-create-control"
          onClick={handleCreateWorkspace}
        >
          <GitBranchPlus className="size-3.5" strokeWidth={2.25} />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
        {shortcutLabel ? <span className="ml-1.5 text-background/60">{shortcutLabel}</span> : null}
      </TooltipContent>
    </Tooltip>
  )
}

function NewThreadButton({
  preserveWorkspaceBoardOpen
}: {
  preserveWorkspaceBoardOpen: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const keybindings = useAppStoreKey('keybindings')
  const shortcutLabel = formatOptionalPrimaryShortcutLabel('thread.create', keybindings)
  const label = t('sidebar.newThread', 'New thread')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          type="button"
          aria-label={label}
          data-workspace-board-preserve-open={preserveWorkspaceBoardOpen ? '' : undefined}
          onClick={() => {
            const claim = currentWindowProjectClaim()
            void startNewThread({
              repo: findProjectWindowRepo(useAppStore.getState().repos, claim),
              launchSource: 'sidebar'
            })
          }}
        >
          <Plus className="size-3.5" strokeWidth={2.25} />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {label}
        {shortcutLabel ? <span className="ml-1.5 text-background/60">{shortcutLabel}</span> : null}
      </TooltipContent>
    </Tooltip>
  )
}

export function SidebarHeaderActions({
  onWorkspaceBoardMenuOpenChange,
  agentsViewActive = false,
  inboxShowing = false,
  activityOptionsTarget,
  projectScoped = false,
  windowScoped = false
}: {
  onWorkspaceBoardMenuOpenChange: (open: boolean) => void
  agentsViewActive?: boolean
  /** Rail on with Activity open: the header is Activity's alone, so the project controls leave. */
  inboxShowing?: boolean
  activityOptionsTarget?: React.Ref<HTMLDivElement>
  projectScoped?: boolean
  windowScoped?: boolean
}): React.JSX.Element {
  const hideAddProject = projectScoped || windowScoped
  const openMenusRef = useRef({ options: false, addProject: false })
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [addProjectOpen, setAddProjectOpen] = useState(false)
  const keptHintOpen = useAppStoreKey('worktreeCardsIntroKeptHintOpen')
  const updateMenuOpen = useCallback(
    (menu: 'options' | 'addProject', open: boolean) => {
      openMenusRef.current[menu] = open
      if (menu === 'options') {
        setOptionsOpen(open)
      } else {
        setAddProjectOpen(open)
      }
      onWorkspaceBoardMenuOpenChange(
        openMenusRef.current.options || openMenusRef.current.addProject
      )
    },
    [onWorkspaceBoardMenuOpenChange]
  )

  // The tour points at New workspace, so it must be showing.
  const tourOpen = useAppStoreKey(
    'activeContextualTourId',
    (tour) => tour === 'workspace-agent-sessions'
  )
  const actionsPinned = optionsOpen || addProjectOpen || keptHintOpen || tourOpen
  const reveal = cn(
    SIDEBAR_HEADER_REVEAL_ON_HOVER_CLASS,
    'can-hover:group-has-[:focus-visible]/sidebar-header:opacity-100',
    actionsPinned && 'can-hover:opacity-100'
  )
  return (
    <div
      className="flex shrink-0 items-center gap-0.5"
      data-sidebar-header-actions=""
      data-sidebar-actions-open={actionsPinned || undefined}
    >
      <div
        ref={activityOptionsTarget}
        // The inbox adds Mark all read beside its options, so its slot grows with them.
        className={
          inboxShowing
            ? 'flex h-6 shrink-0 items-center gap-1'
            : cn('flex size-6 shrink-0 items-center', !agentsViewActive && reveal)
        }
      >
        {agentsViewActive ? null : (
          <SidebarWorkspaceOptionsMenu
            preserveWorkspaceBoardOpen
            onMenuOpenChange={(open) => updateMenuOpen('options', open)}
          />
        )}
      </div>
      {inboxShowing ? null : (
        <>
          {/* The activity view lists agents, not projects. */}
          {hideAddProject || agentsViewActive ? null : (
            <div className={cn('flex shrink-0 items-center', reveal)}>
              <AddProjectButton
                preserveWorkspaceBoardOpen
                onMenuOpenChange={(open) => updateMenuOpen('addProject', open)}
              />
            </div>
          )}
          <div className="relative -mr-2 flex shrink-0 items-center gap-0.5 bg-worktree-sidebar pr-2">
            <div className={cn('flex shrink-0 items-center', reveal)}>
              <NewWorkspaceButton
                preserveWorkspaceBoardOpen
                projectScoped={projectScoped}
                windowScoped={windowScoped}
              />
            </div>
            <NewThreadButton preserveWorkspaceBoardOpen />
          </div>
        </>
      )}
    </div>
  )
}
