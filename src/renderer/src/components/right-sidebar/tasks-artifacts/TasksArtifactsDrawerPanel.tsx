import { useMemo, useState } from 'react'
import { ArrowLeft, Copy, ExternalLink, Layers, ListTodo, Quote } from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { addNativeChatCitation } from '@/components/native-chat/composer/cite/native-chat-cite-store'
import { useCerudenDesktopTriageStore } from '@/components/ceruden-triage/ceruden-desktop-triage-store'
import { useBotForWorkspace } from '@/components/bots/bot-workspace'
import { useBotItems } from '@/components/bots/items/use-bot-items'
import { openBotItem } from '@/components/bots/items/bot-item-open'
import { useArtifactPagination } from '@/components/artifacts/useArtifactPagination'
import { useGeneratedArtifacts } from '@/components/artifacts/generated-artifact-store'
import {
  copyArtifactLink,
  openArtifactInBrowser
} from '@/components/artifacts/artifact-link-actions'
import { ArtifactPreview } from '@/components/artifacts/ArtifactPreview'
import { VisualArtifactsGallery } from '@/components/artifacts/VisualArtifactsGallery'
import {
  mergeVisualArtifacts,
  visualArtifactKindLabel,
  type VisualArtifactItem
} from '@/components/artifacts/visual-artifact-model'
import { TasksCheckpointPanel } from './TasksCheckpointPanel'
import {
  botItemToPipelineTask,
  triageThreadToPipelineTask,
  type PipelineTaskItem
} from './task-checkpoint-pipeline'

export type TasksArtifactsDrawerTab = 'tasks' | 'artifacts'

function DrawerTasksTab({
  overrideItems
}: {
  readonly overrideItems?: readonly PipelineTaskItem[]
}): React.JSX.Element {
  const t = useTranslate()
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const bot = useBotForWorkspace(activeWorktreeId)
  const botItems = useBotItems(overrideItems ? null : bot)
  const triageThreads = useCerudenDesktopTriageStore((state) => state.threads)
  const selectTriageThread = useCerudenDesktopTriageStore((state) => state.selectThread)
  const defaultProjectName = t('rightSidebar.tasksArtifacts.workspaceProject', 'Workspace')

  const items = useMemo<readonly PipelineTaskItem[]>(() => {
    if (overrideItems) {
      return overrideItems
    }
    const list: PipelineTaskItem[] = []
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
  }, [bot, botItems.read, defaultProjectName, overrideItems, selectTriageThread, triageThreads])

  return <TasksCheckpointPanel items={items} />
}

function DrawerArtifactInlinePreview({
  item,
  onBack
}: {
  readonly item: VisualArtifactItem
  readonly onBack: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const readOnly = useWebTeamInviteReadOnly()
  const kindLabel = visualArtifactKindLabel(item.kind, t)
  const hasRichPreview = Boolean(
    item.inlineHtml || item.inlineSvg || (item.shareUrl && !item.previewText && !item.thumbnailUrl)
  )

  return (
    <div data-drawer-artifact-preview={item.slug} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          <span>{t('rightSidebar.tasksArtifacts.backToGallery', 'Gallery')}</span>
        </button>

        <div className="flex items-center gap-1">
          {!readOnly ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() =>
                addNativeChatCitation({
                  id: `artifact:${item.slug}`,
                  kind: 'artifact',
                  title: item.title,
                  subtitle: kindLabel,
                  url: item.shareUrl,
                  excerpt: item.previewText,
                  sourceId: item.slug
                })
              }
            >
              <Quote />
              <span>{t('components.native-chat.cite.button', 'Cite')}</span>
            </Button>
          ) : null}
          {item.shareUrl ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void copyArtifactLink(item.shareUrl ?? '')}
              >
                <Copy />
                <span>{t('auto.components.artifacts.copyLink', 'Copy link')}</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('auto.components.artifacts.openInBrowser', 'Open in browser')}
                onClick={() => openArtifactInBrowser(item.shareUrl ?? '')}
              >
                <ExternalLink />
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="border-b border-border/50 px-3 py-1.5">
        <p className="truncate text-xs font-semibold text-foreground">{item.title}</p>
      </div>

      {hasRichPreview ? (
        <ArtifactPreview
          shareUrl={item.shareUrl}
          inlineHtml={item.inlineHtml}
          inlineSvg={item.inlineSvg}
          artifactTitle={item.title}
        />
      ) : (
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto p-3">
          {item.thumbnailUrl ? (
            <img
              src={item.thumbnailUrl}
              alt={item.title}
              className="mx-auto max-h-96 rounded-lg border border-border object-contain"
            />
          ) : (
            <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs text-foreground">
              {item.previewText ?? item.title}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}

function DrawerArtifactsTab({
  overrideItems,
  nowMs
}: {
  readonly overrideItems?: readonly VisualArtifactItem[]
  readonly nowMs?: number
}): React.JSX.Element {
  const authStatus = useAppStoreKey('cerudenProfileAuthStatus')
  const refreshAuth = appStoreActions.refreshCurrentCerudenProfileAuth
  const generated = useGeneratedArtifacts()
  const pagination = useArtifactPagination(overrideItems ? null : authStatus, refreshAuth)
  const [previewItem, setPreviewItem] = useState<VisualArtifactItem | null>(null)

  const items = useMemo(
    () => overrideItems ?? mergeVisualArtifacts(generated, pagination.artifacts),
    [generated, overrideItems, pagination.artifacts]
  )

  if (previewItem) {
    return <DrawerArtifactInlinePreview item={previewItem} onBack={() => setPreviewItem(null)} />
  }

  return (
    <VisualArtifactsGallery
      items={items}
      nowMs={nowMs}
      loading={!overrideItems && pagination.loading}
      hasMore={!overrideItems && Boolean(pagination.nextCursor)}
      loadingMore={!overrideItems && pagination.loadingMore}
      onLoadMore={overrideItems ? undefined : () => void pagination.loadMoreArtifacts()}
      onOpen={setPreviewItem}
    />
  )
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

  if (!isVisible) {
    return null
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
            type="button"
            role="tab"
            aria-selected={activeTab === 'tasks'}
            onClick={() => setActiveTab('tasks')}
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
            type="button"
            role="tab"
            aria-selected={activeTab === 'artifacts'}
            onClick={() => setActiveTab('artifacts')}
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

      <div role="tabpanel" className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'tasks' ? (
          <DrawerTasksTab overrideItems={tasks} />
        ) : (
          <DrawerArtifactsTab overrideItems={artifacts} nowMs={nowMs} />
        )}
      </div>
    </div>
  )
}
