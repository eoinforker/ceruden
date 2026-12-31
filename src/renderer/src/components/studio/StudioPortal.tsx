import type React from 'react'
import { Suspense, type RefObject } from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { RecoverableRenderErrorBoundary } from '@/components/error-boundaries/RecoverableRenderErrorBoundary'
import type { BrowserViewportPresetId } from '../../../../shared/browser/workspaces/browser-workspace-types'
import type { StudioAnnotationSender } from './studio-agent-delivery'
import type { BrowserPaneStudioController } from './useBrowserPaneStudio'

const StudioHost = lazyWithRetry(() => import('./StudioHost'))

export { useBrowserPaneStudio } from './useBrowserPaneStudio'

export function StudioPortal({
  studio,
  browserTab,
  workspaceId,
  worktreeId,
  isActive,
  pageUrl,
  documentGeneration,
  webviewRef,
  chromeHeaderRef,
  drawerContainer,
  annotationSend
}: {
  studio: BrowserPaneStudioController
  browserTab: { id: string; viewportPresetId?: BrowserViewportPresetId | null }
  workspaceId: string
  worktreeId: string
  isActive: boolean
  pageUrl: string
  documentGeneration: number
  webviewRef: RefObject<Electron.WebviewTag | null>
  chromeHeaderRef: RefObject<HTMLDivElement | null>
  drawerContainer: HTMLDivElement | null
  annotationSend: StudioAnnotationSender
}): React.JSX.Element | null {
  if (!studio.open) {
    return null
  }
  return (
    <RecoverableRenderErrorBoundary
      boundaryId="studio.host"
      surface="overlay"
      resetKey={browserTab.id}
      onReset={studio.closeImmediate}
    >
      <Suspense fallback={null}>
        <StudioHost
          browserPageId={browserTab.id}
          workspaceId={workspaceId}
          worktreeId={worktreeId}
          isActive={isActive}
          pageUrl={pageUrl}
          documentGeneration={documentGeneration}
          viewportPresetId={browserTab.viewportPresetId ?? null}
          webviewRef={webviewRef}
          chromeHeaderRef={chromeHeaderRef}
          drawerContainer={drawerContainer}
          annotationSend={annotationSend}
          requestCloseRef={studio.requestCloseRef}
          onClose={studio.closeImmediate}
        />
      </Suspense>
    </RecoverableRenderErrorBoundary>
  )
}
