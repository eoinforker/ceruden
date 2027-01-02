import { useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, ChevronRight, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { TaskPipelineCard } from './TaskPipelineCard'
import {
  TASK_CHECKPOINT_ORDER,
  groupTasksByCheckpoint,
  taskCheckpointLabel,
  taskCheckpointPillClass,
  type PipelineTaskItem,
  type TaskCheckpointId
} from './task-checkpoint-pipeline'

export type TasksCheckpointPanelProps = {
  readonly items: readonly PipelineTaskItem[]
  readonly onOpenTask?: (item: PipelineTaskItem) => void
  readonly onCiteTask?: (item: PipelineTaskItem) => void
  readonly onStartTask?: () => void
  readonly className?: string
}

export function TasksCheckpointPanel({
  items,
  onOpenTask,
  onCiteTask,
  onStartTask,
  className
}: TasksCheckpointPanelProps): React.JSX.Element {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<TaskCheckpointId | 'all'>('all')
  const [collapsed, setCollapsed] = useState<Readonly<Partial<Record<TaskCheckpointId, boolean>>>>(
    {}
  )

  const allGroups = useMemo(() => groupTasksByCheckpoint(items, query), [items, query])
  const visibleGroups = useMemo(
    () =>
      allGroups.filter(
        (group) =>
          group.items.length > 0 && (activeFilter === 'all' || group.checkpoint === activeFilter)
      ),
    [allGroups, activeFilter]
  )

  const toggleSection = (checkpoint: TaskCheckpointId): void => {
    setCollapsed((current) => ({ ...current, [checkpoint]: !current[checkpoint] }))
  }

  return (
    <div
      data-tasks-checkpoint-panel=""
      className={cn('flex min-h-0 flex-1 flex-col gap-2.5', className)}
    >
      <div className="space-y-2 px-3 pt-2.5">
        <div className="relative flex items-center">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('rightSidebar.tasksArtifacts.searchTasksPlaceholder', 'Filter tasks…')}
            aria-label={t('rightSidebar.tasksArtifacts.searchTasksLabel', 'Filter tasks')}
            className="h-7 w-full rounded-lg border border-border bg-background pr-7 pl-7.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('rightSidebar.tasksArtifacts.clearTaskSearch', 'Clear task filter')}
              className="absolute right-1.5 inline-flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-3" />
            </button>
          ) : null}
        </div>

        <div
          role="group"
          aria-label={t('rightSidebar.tasksArtifacts.checkpointFilter', 'Filter by checkpoint')}
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            aria-pressed={activeFilter === 'all'}
            onClick={() => setActiveFilter('all')}
            className={cn(
              'cursor-pointer rounded-full border px-2 py-0.5 text-3xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              activeFilter === 'all'
                ? 'border-primary/40 bg-primary/10 text-foreground'
                : 'border-border/70 bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
          >
            {t('rightSidebar.tasksArtifacts.allCheckpoints', 'All ({{count}})', {
              count: items.length
            })}
          </button>
          {TASK_CHECKPOINT_ORDER.map((checkpoint) => {
            const count =
              allGroups.find((group) => group.checkpoint === checkpoint)?.items.length ?? 0
            if (count === 0) {
              return null
            }
            const selected = activeFilter === checkpoint
            return (
              <button
                key={checkpoint}
                type="button"
                aria-pressed={selected}
                onClick={() => setActiveFilter(selected ? 'all' : checkpoint)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-3xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  taskCheckpointPillClass(checkpoint),
                  selected && 'ring-1 ring-current/40'
                )}
              >
                <span>{taskCheckpointLabel(checkpoint, t)}</span>
                <span className="opacity-75">{count}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        {visibleGroups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 bg-background/60 px-4 py-8 text-center">
            <CheckCircle2 aria-hidden className="size-5 text-muted-foreground/70" />
            <p className="text-xs font-medium text-foreground">
              {items.length === 0
                ? t('rightSidebar.tasksArtifacts.emptyTasksTitle', 'All clear for now')
                : t('rightSidebar.tasksArtifacts.noMatchingTasks', 'No matching tasks')}
            </p>
            <p className="max-w-56 text-2xs text-muted-foreground">
              {items.length === 0
                ? t(
                    'rightSidebar.tasksArtifacts.emptyTasksDescription',
                    'Active agents, uncommitted diffs, and bot tasks will group here by checkpoint.'
                  )
                : t(
                    'rightSidebar.tasksArtifacts.noMatchingTasksHint',
                    'Clear the filter to see all checkpoints.'
                  )}
            </p>
            {items.length > 0 && (query || activeFilter !== 'all') ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="mt-1"
                onClick={() => {
                  setQuery('')
                  setActiveFilter('all')
                }}
              >
                {t('rightSidebar.tasksArtifacts.clearFilter', 'Clear filter')}
              </Button>
            ) : items.length === 0 && onStartTask ? (
              <Button
                type="button"
                variant="default"
                size="xs"
                className="mt-1"
                onClick={onStartTask}
              >
                <Plus aria-hidden className="size-3" />
                <span>{t('rightSidebar.tasksArtifacts.startTask', 'New chat')}</span>
              </Button>
            ) : null}
          </div>
        ) : (
          visibleGroups.map((group) => {
            const isCollapsed = collapsed[group.checkpoint] === true
            const label = taskCheckpointLabel(group.checkpoint, t)
            return (
              <section
                key={group.checkpoint}
                data-checkpoint-section={group.checkpoint}
                aria-label={label}
                className="space-y-1.5"
              >
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleSection(group.checkpoint)}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="flex items-center gap-1.5">
                    {isCollapsed ? (
                      <ChevronRight aria-hidden className="size-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
                    )}
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2 py-0.5 text-3xs font-semibold',
                        taskCheckpointPillClass(group.checkpoint)
                      )}
                    >
                      {label}
                    </span>
                  </span>
                  <span className="text-3xs font-medium text-muted-foreground">
                    {group.items.length}
                  </span>
                </button>

                {!isCollapsed ? (
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <TaskPipelineCard
                        key={item.id}
                        item={item}
                        onOpen={onOpenTask}
                        onCite={onCiteTask}
                        hideCheckpointPill
                      />
                    ))}
                  </div>
                ) : null}
              </section>
            )
          })
        )}
      </div>
    </div>
  )
}
