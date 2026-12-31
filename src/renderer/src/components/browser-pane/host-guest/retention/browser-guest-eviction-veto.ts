import { useAppStore } from '../../../../store/index'
import { hasActiveBrowserPageDownload } from '../../navigate/browser-page-download-activity'
import { hasOpenShowAndTell } from '../../show-and-tell/open-show-and-tell-pages'
import { browserPageNeedsPaintRetention } from './browser-page-paint-retention-terms'
import { browserGuestActivity } from '../browser-guest-activity'
import { isBrowserPageRendererRecoveryPending } from '../webview-registry'

export function browserPageVetoesGuestEviction(pageId: string): boolean {
  const protection = browserGuestActivity.get(pageId)?.protection
  const state = useAppStore.getState()
  return (
    (protection !== undefined && protection !== 'discardable') ||
    isBrowserPageRendererRecoveryPending(pageId) ||
    browserPageNeedsPaintRetention(pageId) ||
    hasActiveBrowserPageDownload(pageId) ||
    hasOpenShowAndTell(pageId) ||
    Boolean(state.browserAudiblePageIds[pageId])
  )
}
