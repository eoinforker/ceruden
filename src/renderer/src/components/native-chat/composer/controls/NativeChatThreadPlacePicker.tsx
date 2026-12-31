import { useState } from 'react'
import { Check, ChevronDown, Folder, FolderPlus, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import RepoBadgeLabel from '@/components/repo/RepoBadgeLabel'
import { useBotHostLabel } from '@/components/bots/use-bot-host-label'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { moveUnstartedThread } from '@/lib/agent-session/launch/move-unstarted-thread'
import {
  isStarterProject,
  projectWorkspaceId,
  starterWorkspaceId
} from '@/lib/agent-session/launch/thread-place'
import { searchRepos } from '@/lib/workspace/catalog/repo-search'
import { appStoreActions } from '@/store/actions'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { UnstartedThread } from '@/lib/agent-session/launch/unstarted-thread'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { isRepoHidden } from '../../../../../../shared/project/catalog/hidden-projects'
import { getRepoHostIdentity } from '../../../../../../shared/repository/repo-host-identity'
import type { Repo } from '../../../../../../shared/repository/repo-types'

const NO_PROJECT = 'no-project'

/** Where a chat that has not started will run. Picking another place takes the draft along. */
export function NativeChatThreadPlacePicker({
  thread,
  buttonClassName,
  textClassName
}: {
  thread: UnstartedThread
  buttonClassName: string
  textClassName: string
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [moving, setMoving] = useState(false)
  const repos = useAppStoreKey('repos')
  const workspace = useAppStoreFields(
    [
      'activeWorktreeId',
      'activeWorkspaceExecutionHostId',
      'detectedWorktreesByRepo',
      'floatingWorkspacePath',
      'folderWorkspaces',
      'projectGroups',
      'repos',
      'worktreesByRepo'
    ],
    (state) => selectKnownWorktreeById(state, thread.worktreeId, thread.hostId)
  )
  const registrations = repos.filter((repo) => repo.id === workspace?.repoId)
  const current =
    registrations.find((repo) => getRepoExecutionHostId(repo) === thread.hostId) ?? registrations[0]
  const noProjectLabel = t('newThread.noProject', 'No project')
  const inNoProject = current !== undefined && isStarterProject(current)
  const label = inNoProject ? noProjectLabel : (current?.displayName ?? workspace?.displayName)
  const projects = open
    ? searchRepos(
        repos.filter((repo) => !isStarterProject(repo) && !isRepoHidden(repo)),
        query
      )
    : []
  const needle = query.trim().toLowerCase()
  const offersNoProject = noProjectLabel.toLowerCase().includes(needle)

  const close = (): void => {
    setOpen(false)
    setQuery('')
  }
  const moveTo = async (repo: Repo | null): Promise<void> => {
    close()
    if (moving || (repo ? repo === current : inNoProject)) {
      return
    }
    setMoving(true)
    const hostId = repo ? getRepoExecutionHostId(repo) : thread.hostId
    const worktreeId = await (repo ? projectWorkspaceId(repo) : starterWorkspaceId(hostId)).catch(
      (error: unknown) => {
        console.error('Could not find a place for this thread', error)
        return null
      }
    )
    setMoving(false)
    if (worktreeId === null) {
      toast.error(t('newThread.moveFailed', 'Could not move this thread. Try again.'))
    } else if (worktreeId !== thread.worktreeId) {
      moveUnstartedThread({ thread, worktreeId })
    }
  }
  const mark = (selected: boolean): React.JSX.Element => (
    <Check className={cn('size-4', selected ? 'opacity-100' : 'opacity-0')} aria-hidden />
  )

  return (
    <Popover open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={moving}
          className={cn(buttonClassName, 'max-w-56')}
          aria-label={t('newThread.place', 'Project for this thread: {{place}}', { place: label })}
        >
          {inNoProject ? (
            <MessageCircle className="size-3" aria-hidden />
          ) : (
            <Folder className="size-3" aria-hidden />
          )}
          <span className={textClassName}>{label}</span>
          <ChevronDown className="size-3" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-72">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={t('newThread.searchProjects', 'Search projects')}
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>{t('newThread.noMatch', 'No projects match.')}</CommandEmpty>
            {offersNoProject ? (
              <CommandItem value={NO_PROJECT} onSelect={() => void moveTo(null)}>
                {mark(inNoProject)}
                <MessageCircle className="size-3.5 text-muted-foreground" aria-hidden />
                <span className="truncate">{noProjectLabel}</span>
              </CommandItem>
            ) : null}
            {projects.map((repo) => (
              <CommandItem
                key={getRepoHostIdentity(repo)}
                value={getRepoHostIdentity(repo)}
                onSelect={() => void moveTo(repo)}
              >
                {mark(repo === current)}
                <RepoBadgeLabel
                  name={repo.displayName}
                  color={repo.badgeColor}
                  repo={repo}
                  className="min-w-0"
                />
                <ProjectHost hostId={getRepoExecutionHostId(repo)} />
              </CommandItem>
            ))}
          </CommandList>
          <div className="border-t border-border p-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full justify-start"
              onClick={() => {
                close()
                appStoreActions.openModal('add-repo')
              }}
            >
              <FolderPlus className="size-3.5 text-muted-foreground" aria-hidden />
              {t('newThread.addProject', 'Add a project')}
            </Button>
          </div>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** Only a project on another computer names it. */
function ProjectHost({ hostId }: { hostId: ExecutionHostId }): React.JSX.Element | null {
  const label = useBotHostLabel(hostId)
  return label ? (
    <span className="ml-auto max-w-28 shrink-0 truncate text-2xs text-muted-foreground">
      {label}
    </span>
  ) : null
}
