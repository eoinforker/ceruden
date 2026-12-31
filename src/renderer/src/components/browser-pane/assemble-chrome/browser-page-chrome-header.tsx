import type { MutableRefObject, RefObject } from 'react'
import type { BrowserPage as BrowserPageState } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import type { ShareableBrowserArtifactFile } from '../describe-page/browser-artifact-upload'
import type { DocPreviewTextEditControl } from '../workspace-doc/doc-preview-text-edit-control'
import type { GrabModeHook } from '../annotate/grab/useGrabMode'
import { BrowserPageToolbar } from './browser-page-toolbar'
import { BrowserPageDownloadList } from '../navigate/browser-page-download-list'
import { BrowserPageChromeBanners } from './feedback/browser-page-chrome-banners'
import type { useBrowserPageReloadActions } from '../navigate/use-browser-page-reload-actions'
import type { BrowserResourceNotice } from '../navigate/use-browser-page-resource-notices'
import type { useBrowserPageNavigationDownloads } from '../navigate/use-browser-page-navigation-downloads'
import type { useBrowserPageGrabAnnotations } from '../annotate/grab/use-browser-page-grab-annotations'
import type { useBrowserPageAnnotationSend } from '../annotate/delivery/use-browser-page-annotation-send'
import type {
  BrowserChromeElementTools,
  BrowserChromeNoteActions
} from './toolbar/browser-annotate-tool-button'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { ShowAndTell } from '../show-and-tell/ShowAndTell'
import { StudioToggleButton } from '@/components/studio/StudioToggleButton'

export function BrowserPageChromeHeader({
  chromeHeaderRef,
  browserTab,
  workspaceId,
  worktreeId,
  sessionProfileId,
  isActive,
  viewportContainer,
  webviewRef,
  addressBarInputRef,
  dismissAddressBarSuggestionsRef,
  reload,
  nav,
  grab,
  grabAnnotations,
  annotationSend,
  elementTools,
  notes,
  onOpenFind,
  markupIsActive,
  markupStart,
  markupCancel,
  shareableArtifactFile,
  textEdit,
  currentBrowserUrl,
  liveBrowserUrl,
  resolveOpenExternal,
  isBlankTab,
  resourceNotice,
  setResourceNotice,
  studioOpen = false,
  onToggleStudio
}: {
  chromeHeaderRef: RefObject<HTMLDivElement | null>
  browserTab: BrowserPageState
  workspaceId: string
  worktreeId: string
  sessionProfileId: string | null
  isActive: boolean
  viewportContainer: HTMLElement | null
  webviewRef: MutableRefObject<Electron.WebviewTag | null>
  addressBarInputRef: MutableRefObject<HTMLInputElement | null>
  dismissAddressBarSuggestionsRef: MutableRefObject<(() => void) | null>
  reload: ReturnType<typeof useBrowserPageReloadActions>
  nav: ReturnType<typeof useBrowserPageNavigationDownloads>
  grab: GrabModeHook
  grabAnnotations: ReturnType<typeof useBrowserPageGrabAnnotations>
  annotationSend: ReturnType<typeof useBrowserPageAnnotationSend>
  elementTools: BrowserChromeElementTools
  notes: BrowserChromeNoteActions
  onOpenFind: () => void
  markupIsActive: boolean
  markupStart: () => Promise<void>
  markupCancel: () => void
  shareableArtifactFile: ShareableBrowserArtifactFile | null
  textEdit: DocPreviewTextEditControl | null
  currentBrowserUrl: string
  liveBrowserUrl: string
  resolveOpenExternal: (url: string) => (() => void) | null
  isBlankTab: boolean
  resourceNotice: BrowserResourceNotice | null
  setResourceNotice: (notice: string | BrowserResourceNotice | null) => void
  studioOpen?: boolean
  onToggleStudio?: () => void
}): React.JSX.Element {
  return (
    <div ref={chromeHeaderRef} className="pointer-events-auto shrink-0">
      <div className="flex items-stretch">
        <div className="min-w-0 flex-1">
          <BrowserPageToolbar
            browserPageId={browserTab.id}
            workspaceId={workspaceId}
            worktreeId={worktreeId}
            sessionProfileId={sessionProfileId}
            viewportPresetId={browserTab.viewportPresetId ?? null}
            isActive={isActive}
            canGoBack={browserTab.canGoBack}
            canGoForward={browserTab.canGoForward}
            convertedFrom={browserTab.convertedFrom ?? null}
            convertedTo={browserTab.convertedTo ?? null}
            loading={browserTab.loading}
            loadFailed={browserTab.loadError !== null}
            webviewRef={webviewRef}
            reloadMenuOpen={reload.reloadMenuOpen}
            setReloadMenuOpen={reload.setReloadMenuOpen}
            reloadButtonLabel={reload.reloadButtonLabel}
            reloadButtonLabelKind={reload.reloadButtonLabelKind}
            reloadShortcut={reload.reloadShortcut}
            hardReloadShortcut={reload.hardReloadShortcut}
            runReloadTrigger={reload.runReloadTrigger}
            addressBarValue={nav.addressBarValue}
            setAddressBarValue={nav.setAddressBarValue}
            submitAddressBar={nav.submitAddressBar}
            navigateToUrl={nav.navigateToUrl}
            addressBarInputRef={addressBarInputRef}
            dismissAddressBarSuggestionsRef={dismissAddressBarSuggestionsRef}
            elementTools={elementTools}
            grabIdle={grab.state === 'idle'}
            isBlankTab={isBlankTab}
            markupIsActive={markupIsActive}
            markupStart={markupStart}
            markupCancel={markupCancel}
            notes={notes}
            onOpenFind={onOpenFind}
            shareableArtifactFile={shareableArtifactFile}
            textEdit={textEdit}
            currentBrowserUrl={currentBrowserUrl}
            onOpenExternal={resolveOpenExternal(liveBrowserUrl)}
          />
        </div>
        {isWebClientLocation() ? null : (
          <div className="flex shrink-0 items-center gap-1 border-b border-strip-border bg-(--pane-header) pr-2">
            <ShowAndTell
              browserPageId={browserTab.id}
              worktreeId={worktreeId}
              isActive={isActive}
              canRecord={!isBlankTab && !browserTab.loadError}
              container={viewportContainer}
              onBeforeStart={markupCancel}
            />
            {onToggleStudio ? (
              <StudioToggleButton
                studioOpen={studioOpen}
                disabled={isBlankTab}
                onToggleStudio={onToggleStudio}
              />
            ) : null}
          </div>
        )}
      </div>
      <BrowserPageDownloadList
        visibleDownloads={nav.visibleDownloads}
        onOpenDownloadedFile={nav.handleOpenDownloadedFile}
        onShowDownloadedFile={nav.handleShowDownloadedFile}
        onDismissDownload={nav.dismissBrowserDownload}
      />
      <BrowserPageChromeBanners
        browserPageId={browserTab.id}
        pageUrl={liveBrowserUrl}
        resolveOpenExternal={resolveOpenExternal}
        showGrabBanner={false}
        resourceNotice={resourceNotice}
        setResourceNotice={setResourceNotice}
        onReloadPage={() => reload.reloadWebviewOrRecoverGuest(false)}
        signInImport={{
          profileId: sessionProfileId,
          onImported: ({ site, browserLabel, summary }) =>
            setResourceNotice({
              kind: 'cookies-imported',
              count: summary.importedCookies,
              fromSignIn: { site, browserLabel }
            })
        }}
        tools={{ grab, grabAnnotations, annotationSend }}
        worktreeId={worktreeId}
      />
    </div>
  )
}
