import { ArrowUpRight, Bot, FolderGit2, Layers, Quote } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import {
  addNativeChatCitation,
  isCiteShortcutEvent
} from '@/components/native-chat/composer/cite/native-chat-cite-store'
import {
  taskCheckpointLabel,
  taskCheckpointPillClass,
  type PipelineTaskItem,
  type TaskProjectKind
} from './task-checkpoint-pipeline'

function ProjectKindIcon({ kind }: { kind: TaskProjectKind }): React.JSX.Element {
  if (kind === 'bot') {
    return <Bot aria-hidden className="size-3 shrink-0" />
  }
  if (kind === 'repo') {
    return <FolderGit2 aria-hidden className="size-3 shrink-0" />
  }
  return <Layers aria-hidden className="size-3 shrink-0" />
}

export type TaskPipelineCardProps = {
  readonly item: PipelineTaskItem
  readonly onOpen?: (item: PipelineTaskItem) => void
  readonly onCite?: (item: PipelineTaskItem) => void
  readonly hideCheckpointPill?: boolean
}

export function TaskPipelineCard({
  item,
  onOpen,
  onCite,
  hideCheckpointPill = false
}: TaskPipelineCardProps): React.JSX.Element {
  const t = useTranslate()
  const readOnly = useWebTeamInviteReadOnly()
  const statusLabel = taskCheckpointLabel(item.checkpoint, t)
  const pillClass = taskCheckpointPillClass(item.checkpoint)

  const handleOpen = (): void => {
    if (onOpen) {
      onOpen(item)
      return
    }
    item.onOpen?.()
  }

  const handleCite = (): void => {
    if (readOnly) {
      return
    }
    if (onCite) {
      onCite(item)
      return
    }
    addNativeChatCitation({
      id: `task:${item.id}`,
      kind: 'task',
      title: item.title,
      subtitle: item.projectName,
      status: statusLabel,
      url: item.url,
      excerpt: item.statusDetail,
      sourceId: item.sourceId ?? item.id
    })
  }

  return (
    <article
      data-task-pipeline-card={item.id}
      data-task-checkpoint={item.checkpoint}
      onKeyDown={(event) => {
        if (!readOnly && isCiteShortcutEvent(event)) {
          event.preventDefault()
          handleCite()
        }
      }}
      className="ceruden-calm-card flex flex-col gap-1.5 rounded-xl border p-2.5 transition-colors"
    >
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={handleOpen}
          className="min-w-0 flex-1 cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <p className="line-clamp-2 text-xs font-medium text-foreground">{item.title}</p>
        </button>
        {!hideCheckpointPill ? (
          <span
            data-task-status-pill={item.checkpoint}
            className={cn(
              'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-3xs font-medium whitespace-nowrap',
              pillClass
            )}
          >
            {statusLabel}
          </span>
        ) : null}
      </div>

      {item.statusDetail ? (
        <p className="truncate text-2xs text-muted-foreground">{item.statusDetail}</p>
      ) : null}

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span
          data-task-project-badge=""
          className="inline-flex min-w-0 items-center gap-1 rounded-md bg-muted/75 px-1.5 py-0.5 text-3xs font-medium text-muted-foreground"
        >
          <ProjectKindIcon kind={item.projectKind} />
          <span className="truncate">{item.projectName}</span>
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleOpen}
            aria-label={t('rightSidebar.tasksArtifacts.openTask', 'Open {{title}}', {
              title: item.title
            })}
            className="inline-flex h-6 cursor-pointer items-center gap-0.5 rounded-md border border-border/70 bg-background px-1.5 text-3xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span>{t('rightSidebar.tasksArtifacts.open', 'Open')}</span>
            <ArrowUpRight aria-hidden className="size-2.5" />
          </button>

          {!readOnly ? (
            <button
              type="button"
              onClick={handleCite}
              aria-label={t('rightSidebar.tasksArtifacts.citeTask', 'Cite {{title}}', {
                title: item.title
              })}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-background px-1.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Quote aria-hidden className="size-2.5" />
              <span>{t('components.native-chat.cite.button', 'Cite')}</span>
            </button>
          ) : null}
        </div>
      </div>
    </article>
  )
}
