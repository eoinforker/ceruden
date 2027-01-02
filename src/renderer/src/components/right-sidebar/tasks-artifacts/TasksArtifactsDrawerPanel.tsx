import { useId, useMemo, useRef, useState } from 'react'
import { Layers, ListTodo } from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useCerudenDesktopTriageStore } from '@/components/ceruden-triage/ceruden-desktop-triage-store'
import { useBotForWorkspace } from '@/components/bots/bot-workspace'
import { useBotItems } from '@/components/bots/items/use-bot-items'
import { openBotItem } from '@/components/bots/items/bot-item-open'
import { useLiveDashboardSnapshot } from '@/components/dashboard/snapshot/useLiveDashboardSnapshot'
import type { VisualArtifactItem } from '@/components/artifacts/visual-artifact-model'
import { DrawerArtifactsTab } from './DrawerArtifactsTab'
import { TasksCheckpointPanel } from './TasksCheckpointPanel'
import {
  botItemToPipelineTask,
  triageThreadToPipelineTask,
  type PipelineTaskItem
} from './task-checkpoint-pipeline'
import {
  parseDirtyCountsSignature,
  projectDashboardSnapshotToPipelineTasks,
  serializeDirtyCountsByWorktree
} from './live-workspace-tasks'

export type TasksArtifactsDrawerTab = 'tasks' | 'artifacts'

function startNewChatTask(): void {
  appStoreActions.setActiveView('terminal')
  appStoreActions.setActiveWorktree(null)
}

function LiveDrawerTasksTab(): React.JSX.Element {
  const t = useTranslate()
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const dirtySignature = useAppStoreKey('gitStatusByWorktree', serializeDirtyCountsByWorktree)
  const snapshot = useLiveDashboardSnapshot()
  const bot = useBotForWorkspace(activeWorktreeId)
  const botItems = useBotItems(bot)
  const triageThreads = useCerudenDesktopTriageStore((state) => state.threads)
  const selectTriageThread = useCerudenDesktopTriageStore((state) => state.selectThread)
  const defaultProjectName = t('rightSidebar.tasksArtifacts.workspaceProject', 'Workspace')

  const dirtyCounts = useMemo(() => parseDirtyCountsSignature(dirtySignature), [dirtySignature])

  const items = useMemo<readonly PipelineTaskItem[]>(() => {
    const list: PipelineTaskItem[] = [
      ...projectDashboardSnapshotToPipelineTasks(snapshot, dirtyCounts)
    ]
    if (bot && botItems.read?.items) {
      for (const item of botItems.read.items) {
        list.push(
          botItemToPipelineTask(item, bot.name || defaultProjectName, () => {
            openBotItem(bot, item.uid)
          })
        )
      }
    }
    for (const thread of triageThreads) {
      list.push(
        triageThreadToPipelineTask(thread, defaultProjectName, () => {
          selectTriageThread(thread.id)
        })
      )
    }
    return list
  }, [
    bot,
    botItems.read,
    defaultProjectName,
    dirtyCounts,
    selectTriageThread,
    snapshot,
    triageThreads
  ])

  return <TasksCheckpointPanel items={items} onStartTask={startNewChatTask} />
}

function DrawerTasksTab({
  overrideItems
}: {
  readonly overrideItems?: readonly PipelineTaskItem[]
}): React.JSX.Element {
  if (overrideItems) {
    return <TasksCheckpointPanel items={overrideItems} onStartTask={startNewChatTask} />
  }
  return <LiveDrawerTasksTab />
}

export type TasksArtifactsDrawerPanelProps = {
  readonly isVisible?: boolean
  readonly initialTab?: TasksArtifactsDrawerTab
  readonly tasks?: readonly PipelineTaskItem[]
  readonly artifacts?: readonly VisualArtifactItem[]
  readonly nowMs?: number
}

/** Lazy-loaded right-hand drawer combining plain-English Tasks checkpoints and the Visual Artifacts Gallery. */
export default function TasksArtifactsDrawerPanel({
  isVisible = true,
  initialTab = 'tasks',
  tasks,
  artifacts,
  nowMs
}: TasksArtifactsDrawerPanelProps): React.JSX.Element | null {
  const t = useTranslate()
  const [activeTab, setActiveTab] = useState<TasksArtifactsDrawerTab>(initialTab)
  const idPrefix = useId()
  const tasksTabRef = useRef<HTMLButtonElement>(null)
  const artifactsTabRef = useRef<HTMLButtonElement>(null)

  if (!isVisible) {
    return null
  }

  const tasksTabId = `${idPrefix}-tasks-tab`
  const artifactsTabId = `${idPrefix}-artifacts-tab`
  const tasksPanelId = `${idPrefix}-tasks-panel`
  const artifactsPanelId = `${idPrefix}-artifacts-panel`

  const activateTab = (next: TasksArtifactsDrawerTab): void => {
    setActiveTab(next)
    if (next === 'tasks') {
      tasksTabRef.current?.focus()
    } else {
      artifactsTabRef.current?.focus()
    }
  }

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      activateTab(activeTab === 'tasks' ? 'artifacts' : 'tasks')
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      activateTab('tasks')
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      activateTab('artifacts')
    }
  }

  return (
    <div
      data-tasks-artifacts-drawer=""
      className="ceruden-calm-drawer-surface flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <div className="border-b border-border/70 px-3 py-2">
        <div
          role="tablist"
          aria-label={t('rightSidebar.tasksArtifacts.tabsLabel', 'Tasks and Artifacts')}
          className="grid grid-cols-2 gap-1 rounded-lg border border-border/70 bg-muted/65 p-0.5"
        >
          <button
            ref={tasksTabRef}
            id={tasksTabId}
            type="button"
            role="tab"
            tabIndex={activeTab === 'tasks' ? 0 : -1}
            aria-selected={activeTab === 'tasks'}
            aria-controls={tasksPanelId}
            onClick={() => setActiveTab('tasks')}
            onKeyDown={handleTabKeyDown}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activeTab === 'tasks'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <ListTodo aria-hidden className="size-3.5" />
            <span>{t('rightSidebar.tasksArtifacts.tasksTab', 'Tasks')}</span>
          </button>

          <button
            ref={artifactsTabRef}
            id={artifactsTabId}
            type="button"
            role="tab"
            tabIndex={activeTab === 'artifacts' ? 0 : -1}
            aria-selected={activeTab === 'artifacts'}
            aria-controls={artifactsPanelId}
            onClick={() => setActiveTab('artifacts')}
            onKeyDown={handleTabKeyDown}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activeTab === 'artifacts'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Layers aria-hidden className="size-3.5" />
            <span>{t('rightSidebar.tasksArtifacts.artifactsTab', 'Artifacts')}</span>
          </button>
        </div>
      </div>

      <div
        role="tabpanel"
        id={activeTab === 'tasks' ? tasksPanelId : artifactsPanelId}
        aria-labelledby={activeTab === 'tasks' ? tasksTabId : artifactsTabId}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {activeTab === 'tasks' ? (
          <DrawerTasksTab overrideItems={tasks} />
        ) : (
          <DrawerArtifactsTab
            overrideItems={artifacts}
            nowMs={nowMs}
            onStartChat={startNewChatTask}
          />
        )}
      </div>
    </div>
  )
}
