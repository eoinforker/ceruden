import { useEffect } from 'react'
import { scrollBrowserPageViewport } from './browser-page-viewport'

/** Scrolls the pane when main asks, which it does only while a preset or an agent's viewport outsizes it. */
export function useBrowserPageScrollRequests(
  browserPageId: string,
  scroller: HTMLElement | null
): void {
  useEffect(() => {
    const subscribe = window.api.ui.onScrollBrowserPage
    if (!subscribe || !scroller) {
      return
    }
    return subscribe((event) => {
      if (event.browserPageId === browserPageId) {
        scrollBrowserPageViewport(browserPageId, event.deltaX, event.deltaY)
      }
    })
  }, [browserPageId, scroller])
}
