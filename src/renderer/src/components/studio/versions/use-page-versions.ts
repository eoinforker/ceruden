import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import {
  buildShowPageVersionScript,
  buildStopPageVersionsScript,
  buildWatchPageVersionsScript,
  readPageVersionsMessage,
  type PageVersions
} from '../../../../../shared/studio'
import { execWebviewSafe } from '../useStudioWebviewBridge'

/** The versions a page holds, and which one each place shows. */
export function usePageVersions(
  webviewRef: RefObject<Electron.WebviewTag | null>,
  enabled: boolean
): { versions: readonly PageVersions[]; show: (place: string, name: string) => void } {
  const [versions, setVersions] = useState<readonly PageVersions[]>([])
  // The page forgets on reload, which an agent's edit often causes.
  const shownRef = useRef<Record<string, string>>({})

  useEffect(() => {
    const webview = webviewRef.current
    if (!webview || !enabled) {
      setVersions([])
      return
    }
    const watch = (): void => {
      setVersions([])
      execWebviewSafe(webview, buildWatchPageVersionsScript(shownRef.current))
    }
    const onConsole = (event: Event): void => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: webview 'console-message' events carry this shape.
      const next = readPageVersionsMessage((event as Electron.ConsoleMessageEvent).message)
      if (next) {
        setVersions(next)
      }
    }
    webview.addEventListener('console-message', onConsole)
    webview.addEventListener('dom-ready', watch)
    watch()
    return () => {
      webview.removeEventListener('console-message', onConsole)
      webview.removeEventListener('dom-ready', watch)
      execWebviewSafe(webview, buildStopPageVersionsScript())
    }
  }, [enabled, webviewRef])

  const show = useCallback(
    (place: string, name: string) => {
      shownRef.current = { ...shownRef.current, [place]: name }
      execWebviewSafe(webviewRef.current, buildShowPageVersionScript(place, name))
    },
    [webviewRef]
  )
  return { versions, show }
}
