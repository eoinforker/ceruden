import { useEffect, useRef, useState, type RefObject } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { translate } from '@/i18n/i18n'
import { isLoopbackBrowserUrl } from '../../../../../shared/browser/navigation/loopback-browser-url'
import {
  PAGE_ERROR_SCRIPT,
  readPageError,
  type PageError
} from '../../../../../shared/browser/page-error/page-error'

const CHECK_EVERY_MS = 2_000

function sourcePath(sourceId: string): string | null {
  try {
    const { pathname } = new URL(sourceId)
    return pathname.includes('/node_modules/') ? null : pathname.replace(/^\//, '') || null
  } catch {
    return null
  }
}

export async function isShowingPageError(webview: Electron.WebviewTag | null): Promise<boolean> {
  try {
    const reading: unknown = await webview?.executeJavaScript(PAGE_ERROR_SCRIPT, false)
    return readPageError(reading, null) !== null
  } catch {
    return false
  }
}

/** Watches the page you are building. Error screens appear without a navigation, so it looks again. */
export function usePageError(
  webviewRef: RefObject<Electron.WebviewTag | null>,
  url: string,
  isActive: boolean
): PageError | null {
  const [error, setError] = useState<PageError | null>(null)
  const crashRef = useRef<PageError | null>(null)
  const watching = isLoopbackBrowserUrl(url)
  // Listens in background tabs too, so a crash there is still known when you come back.
  useEffect(() => {
    if (!watching) {
      return
    }
    let bound: Electron.WebviewTag | null = null
    const onConsole = (event: Electron.ConsoleMessageEvent): void => {
      const uncaught = /^Uncaught (?:\(in promise\) )?(.+)/.exec(event.message)
      if (uncaught) {
        crashRef.current = {
          title: translate('browser.pageError.crashed', 'The page is blank'),
          message: uncaught[1]!.slice(0, 600),
          location: sourcePath(event.sourceId),
          code: null
        }
      }
    }
    const onStart = (event: Electron.DidStartNavigationEvent): void => {
      if (event.isMainFrame && !event.isInPlace) {
        crashRef.current = null
        setError(null)
      }
    }
    const unbind = (): void => {
      bound?.removeEventListener('console-message', onConsole)
      bound?.removeEventListener('did-start-navigation', onStart)
      bound = null
    }
    // The page element is attached after this runs, and replaced when a page is recovered.
    const bind = (): void => {
      const webview = webviewRef.current
      if (webview === bound) {
        return
      }
      unbind()
      bound = webview
      webview?.addEventListener('console-message', onConsole)
      webview?.addEventListener('did-start-navigation', onStart)
    }
    let live = true
    queueMicrotask(() => {
      if (live) {
        bind()
      }
    })
    const stop = installWindowVisibilityInterval({ run: bind, intervalMs: CHECK_EVERY_MS })
    return () => {
      live = false
      stop()
      unbind()
      crashRef.current = null
      setError(null)
    }
  }, [watching, webviewRef])

  useEffect(() => {
    if (!watching || !isActive) {
      return
    }
    let live = true
    let reading = false
    const check = async (): Promise<void> => {
      const webview = webviewRef.current
      if (reading || !webview) {
        return
      }
      reading = true
      try {
        const next = readPageError(
          await webview.executeJavaScript(PAGE_ERROR_SCRIPT, false),
          crashRef.current
        )
        if (live) {
          setError((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next))
        }
      } catch {
        // The page is between documents; the next look settles it.
      }
      reading = false
    }
    const stop = installWindowVisibilityInterval({
      run: () => void check(),
      intervalMs: CHECK_EVERY_MS
    })
    return () => {
      live = false
      stop()
    }
  }, [isActive, watching, webviewRef])
  return isActive ? error : null
}
