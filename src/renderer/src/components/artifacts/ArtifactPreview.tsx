import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertCircle, Loader2, MapPin } from 'lucide-react'
import { CERUDEN_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE } from '../../../../shared/browser/guest-lifecycle/browser-guest-web-preferences'
import { moveFocusToRendererBeforeWebviewDetach } from '@/components/browser-pane/host-guest/webview-registry'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import type { ArtifactRegionComment, ArtifactRegionKind } from './artifact-region-comments'
import { ArtifactRegionCommentOverlay } from './ArtifactRegionCommentOverlay'
import { InlineGenUiCard } from './InlineGenUiCard'

type PreviewState = 'loading' | 'ready' | 'unavailable'
const ARTIFACT_PREVIEW_LOAD_TIMEOUT_MS = 20_000
const EMPTY_REGION_COMMENTS: readonly ArtifactRegionComment[] = []

export type ArtifactPreviewProps = {
  readonly shareUrl?: string
  readonly inlineHtml?: string
  readonly inlineSvg?: string
  readonly artifactTitle?: string
  readonly artifactKind?: ArtifactRegionKind
  readonly initialComments?: readonly ArtifactRegionComment[]
  readonly onSendRegionComments?: (
    prompt: string,
    comments: readonly ArtifactRegionComment[]
  ) => void | Promise<void>
}

function scheduleArtifactPreviewTimeout(onTimeout: () => void): () => void {
  const timeout = setTimeout(onTimeout, ARTIFACT_PREVIEW_LOAD_TIMEOUT_MS)
  return () => clearTimeout(timeout)
}

function artifactPreviewUrl(shareUrl: string): string {
  const url = new URL(shareUrl)
  url.searchParams.set('embed', '1')
  return url.toString()
}

function attachArtifactWebview({
  container,
  partition,
  shareUrl,
  onLoadStarted,
  onLoadStopped,
  onLoadFailed
}: {
  container: HTMLDivElement
  partition: string
  shareUrl: string
  onLoadStarted: () => void
  onLoadStopped: () => void
  onLoadFailed: (event: Electron.DidFailLoadEvent) => void
}): () => void {
  const webview = document.createElement('webview') as Electron.WebviewTag
  webview.setAttribute('partition', partition)
  webview.setAttribute('webpreferences', CERUDEN_BROWSER_GUEST_WEB_PREFERENCES_ATTRIBUTE)
  webview.setAttribute(
    'aria-label',
    translate('auto.components.artifacts.preview', 'Artifact preview')
  )
  webview.style.display = 'flex'
  webview.style.width = '100%'
  webview.style.height = '100%'
  webview.style.border = 'none'
  // Why: forcing white flashes beneath dark artifact pages during navigation.
  webview.addEventListener('did-start-loading', onLoadStarted)
  webview.addEventListener('did-stop-loading', onLoadStopped)
  webview.addEventListener('did-fail-load', onLoadFailed)
  container.appendChild(webview)
  webview.setAttribute('src', artifactPreviewUrl(shareUrl))

  return () => {
    webview.removeEventListener('did-start-loading', onLoadStarted)
    webview.removeEventListener('did-stop-loading', onLoadStopped)
    webview.removeEventListener('did-fail-load', onLoadFailed)
    moveFocusToRendererBeforeWebviewDetach(webview)
    webview.remove()
  }
}

export function ArtifactPreview({
  shareUrl,
  inlineHtml,
  inlineSvg,
  artifactTitle,
  artifactKind,
  initialComments = EMPTY_REGION_COMMENTS,
  onSendRegionComments
}: ArtifactPreviewProps): React.JSX.Element {
  const t = useTranslate()
  const containerRef = useRef<HTMLDivElement>(null)
  const hasInlineContent = Boolean(inlineHtml || inlineSvg)
  const [state, setState] = useState<PreviewState>(hasInlineContent ? 'ready' : 'loading')
  const [annotateActive, setAnnotateActive] = useState(false)
  const [comments, setComments] = useState<ArtifactRegionComment[]>(() => [...initialComments])

  useEffect(() => {
    if (hasInlineContent || !shareUrl) {
      setState(hasInlineContent ? 'ready' : 'unavailable')
      return
    }
    let disposed = false
    let detachPreview: (() => void) | undefined
    let cancelLoadTimeout: (() => void) | undefined
    let loadFailed = false
    const clearLoadTimeout = (): void => {
      cancelLoadTimeout?.()
      cancelLoadTimeout = undefined
    }
    const startLoadTimeout = (): void => {
      clearLoadTimeout()
      cancelLoadTimeout = scheduleArtifactPreviewTimeout(() => {
        loadFailed = true
        setState('unavailable')
      })
    }
    const onLoadStarted = (): void => {
      loadFailed = false
      setState('loading')
      startLoadTimeout()
    }
    const onLoadStopped = (): void => {
      clearLoadTimeout()
      if (!loadFailed) {
        setState('ready')
      }
    }
    const onLoadFailed = (event: Electron.DidFailLoadEvent): void => {
      if (!event.isMainFrame || event.errorCode === -3) {
        return
      }
      clearLoadTimeout()
      loadFailed = true
      setState('unavailable')
    }

    const browserApi = window.api?.browser
    if (!browserApi?.sessionResolvePartition) {
      setState('unavailable')
      return
    }
    setState('loading')
    startLoadTimeout()
    void browserApi
      .sessionResolvePartition({ profileId: null })
      .then((partition) => {
        if (disposed || !partition || !containerRef.current) {
          if (!disposed) {
            clearLoadTimeout()
            setState('unavailable')
          }
          return
        }

        detachPreview = attachArtifactWebview({
          container: containerRef.current,
          partition,
          shareUrl,
          onLoadStarted,
          onLoadStopped,
          onLoadFailed
        })
        startLoadTimeout()
      })
      .catch(() => {
        if (!disposed) {
          clearLoadTimeout()
          setState('unavailable')
        }
      })

    return () => {
      disposed = true
      clearLoadTimeout()
      detachPreview?.()
    }
  }, [hasInlineContent, shareUrl])

  const openPinCount = comments.filter((item) => item.status === 'open').length
  const handleToggleAnnotate = useCallback((): void => {
    setAnnotateActive((curr) => !curr)
  }, [])

  return (
    <div className="flex min-h-0 flex-1 bg-muted/20 p-3">
      <div
        className="relative flex min-h-0 flex-1 overflow-hidden rounded-xl border border-border/70 bg-editor-surface shadow-xs"
        ref={containerRef}
      >
        {hasInlineContent ? (
          <div className="scrollbar-sleek flex min-h-0 flex-1 overflow-auto p-3">
            <InlineGenUiCard
              html={inlineHtml}
              svg={inlineSvg}
              title={artifactTitle}
              className="flex-1"
            />
          </div>
        ) : null}
        {!hasInlineContent && state === 'loading' ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-editor-surface">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : null}
        {!hasInlineContent && state === 'unavailable' ? (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-editor-surface px-6 text-center">
            <AlertCircle className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">
              {t('auto.components.artifacts.previewUnavailable', 'Preview unavailable')}
            </p>
            <p className="max-w-sm text-xs text-muted-foreground">
              {t(
                'auto.components.artifacts.previewUnavailableDescription',
                'Open this artifact in your browser to view it.'
              )}
            </p>
          </div>
        ) : null}
        <div className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1.5">
          {openPinCount > 0 ? <Badge variant="default">{openPinCount}</Badge> : null}
          <Button
            type="button"
            variant={annotateActive ? 'default' : 'outline'}
            size="xs"
            onClick={handleToggleAnnotate}
          >
            <MapPin />
            <span>
              {annotateActive
                ? t('ceruden.artifacts.doneAnnotating', 'Done pinning')
                : t('ceruden.artifacts.pinRegion', 'Pin region')}
            </span>
          </Button>
        </div>
        <ArtifactRegionCommentOverlay
          comments={comments}
          onChange={setComments}
          active={annotateActive}
          artifactTitle={artifactTitle}
          artifactUrl={shareUrl}
          artifactKind={artifactKind ?? (hasInlineContent ? 'html' : 'artifact')}
          onSendToAgent={onSendRegionComments}
        />
      </div>
    </div>
  )
}
