import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Copy, ExternalLink, Plus, Quote, Sparkles } from 'lucide-react'
import { useAppStore } from '@/store/index'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { addNativeChatCitation } from '@/components/native-chat/composer/cite/native-chat-cite-store'
import { useArtifactPagination } from '@/components/artifacts/useArtifactPagination'
import {
  buildLocalWorkspaceArtifacts,
  useGeneratedArtifacts,
  type LocalWorkspaceArtifactAction
} from '@/components/artifacts/generated-artifact-store'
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

function findWorktreePathInStore(worktreeId: string): string | undefined {
  const state = useAppStore.getState()
  for (const list of Object.values(selectWorktreesByRepo(state))) {
    const match = list.find((wt) => wt.id === worktreeId)
    if (match?.path) {
      return match.path
    }
  }
  return undefined
}

function executeLocalArtifactAction(action: LocalWorkspaceArtifactAction): void {
  if (action.kind === 'open-file') {
    appStoreActions.setActiveView('terminal')
    appStoreActions.setActiveFile(action.fileId, action.worktreeId)
    return
  }
  const worktreePath = action.worktreePath ?? findWorktreePathInStore(action.worktreeId)
  appStoreActions.setActiveView('terminal')
  if (worktreePath) {
    appStoreActions.openAllDiffs(action.worktreeId, worktreePath)
  }
}

function DrawerArtifactInlinePreview({
  item,
  localAction,
  onBack
}: {
  readonly item: VisualArtifactItem
  readonly localAction?: LocalWorkspaceArtifactAction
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
          {localAction ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => executeLocalArtifactAction(localAction)}
            >
              <span>{t('rightSidebar.tasksArtifacts.openInWorkspace', 'Open')}</span>
              <ArrowUpRight />
            </Button>
          ) : null}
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

function DrawerArtifactsEmptyState({
  onStartChat
}: {
  readonly onStartChat: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex min-h-0 flex-1 flex-col p-3">
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 bg-background/60 px-4 py-8 text-center">
        <Sparkles aria-hidden className="size-5 text-muted-foreground/70" />
        <p className="text-xs font-medium text-foreground">
          {t('artifacts.gallery.emptyTitle', 'No artifacts yet')}
        </p>
        <p className="max-w-56 text-2xs text-muted-foreground">
          {t(
            'rightSidebar.tasksArtifacts.emptyArtifactsLocalDescription',
            'Workspace diffs, Markdown or HTML previews, and agent outputs appear here automatically — no sign-in required.'
          )}
        </p>
        <Button type="button" variant="default" size="xs" className="mt-1" onClick={onStartChat}>
          <Plus aria-hidden className="size-3" />
          <span>{t('rightSidebar.tasksArtifacts.startTask', 'New chat')}</span>
        </Button>
      </div>
    </div>
  )
}

export function DrawerArtifactsTab({
  overrideItems,
  nowMs,
  onStartChat
}: {
  readonly overrideItems?: readonly VisualArtifactItem[]
  readonly nowMs?: number
  readonly onStartChat: () => void
}): React.JSX.Element {
  const authStatus = useAppStoreKey('cerudenProfileAuthStatus')
  const activeWorktreeId = useAppStoreKey('activeWorktreeId')
  const activeGitEntries = useAppStoreEntry('gitStatusByWorktree', activeWorktreeId)
  const openFiles = useAppStoreKey('openFiles')
  const refreshAuth = appStoreActions.refreshCurrentCerudenProfileAuth
  const generated = useGeneratedArtifacts()
  const pagination = useArtifactPagination(overrideItems ? null : authStatus, refreshAuth)
  const [previewItem, setPreviewItem] = useState<VisualArtifactItem | null>(null)
  const [mountIso] = useState(() => new Date(nowMs ?? Date.now()).toISOString())

  const localEntries = useMemo(() => {
    if (overrideItems) {
      return []
    }
    return buildLocalWorkspaceArtifacts({
      activeWorktreeId,
      activeGitEntries: activeGitEntries ?? [],
      openFiles,
      nowIso: mountIso
    })
  }, [activeGitEntries, activeWorktreeId, mountIso, openFiles, overrideItems])

  const localActionBySlug = useMemo(() => {
    const map = new Map<string, LocalWorkspaceArtifactAction>()
    for (const entry of localEntries) {
      map.set(entry.item.slug, entry.action)
    }
    return map
  }, [localEntries])

  const items = useMemo(() => {
    if (overrideItems) {
      return overrideItems
    }
    const localItems = localEntries.map((entry) => entry.item)
    return mergeVisualArtifacts([...generated, ...localItems], pagination.artifacts)
  }, [generated, localEntries, overrideItems, pagination.artifacts])

  const loading = !overrideItems && pagination.loading

  if (previewItem) {
    return (
      <DrawerArtifactInlinePreview
        item={previewItem}
        localAction={localActionBySlug.get(previewItem.slug)}
        onBack={() => setPreviewItem(null)}
      />
    )
  }

  if (!loading && items.length === 0) {
    return <DrawerArtifactsEmptyState onStartChat={onStartChat} />
  }

  return (
    <VisualArtifactsGallery
      items={items}
      nowMs={nowMs}
      loading={loading}
      hasMore={!overrideItems && Boolean(pagination.nextCursor)}
      loadingMore={!overrideItems && pagination.loadingMore}
      onLoadMore={overrideItems ? undefined : () => void pagination.loadMoreArtifacts()}
      onOpen={setPreviewItem}
    />
  )
}
