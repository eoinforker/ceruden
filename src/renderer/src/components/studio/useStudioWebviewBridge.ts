import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import {
  buildApplyOverridesScript,
  buildApplyTextScript,
  buildDestroyBridgeScript,
  buildRestoreTextScript,
  buildStopWatchingPageScript,
  buildWatchPageScript,
  buildStudioEditBridgeScript,
  buildScanAnchorsScript,
  buildSetBridgeModeScript,
  parseBridgeConsoleMessage,
  resolveAnchorStatus,
  type AnchorStatus,
  type CollapsedTargetEdits,
  type CommentAnchor,
  type CommentThread,
  type SelectedElementSnapshot,
  type StudioToolMode
} from '../../../../shared/studio'
import { isPageDocumentNavigationStart } from '../browser-pane/host-guest/lifecycle/browser-page-webview-navigation-handlers'

export function execWebviewSafe(webview: Electron.WebviewTag | null, script: string): void {
  if (!webview || typeof webview.executeJavaScript !== 'function') {
    return
  }
  try {
    void Promise.resolve(webview.executeJavaScript(script, false)).catch(() => {})
  } catch {
    // Ignore when the guest webview is not yet attached or mid-navigation.
  }
}

export function stripUrlFragment(url: string | undefined | null): string {
  return typeof url === 'string' ? url.split('#')[0] : ''
}

/** In-page route changes invalidate selection/draft overlays, while hash-only updates preserve them. */
export function shouldResetStudioForInPageNavigation(
  previousPath: string | null,
  nextUrl: string | undefined
): boolean {
  if (typeof nextUrl !== 'string' || !nextUrl) {
    return false
  }
  const nextPath = stripUrlFragment(nextUrl)
  return previousPath !== null && previousPath !== nextPath
}

export function useStudioWebviewBridge({
  nonce,
  webviewRef,
  pageUrl,
  documentGeneration,
  mode,
  overridesCss,
  collapsed,
  threads,
  onSelect,
  onClear,
  onTextCommit,
  onCommentPin,
  onAnchorStatuses,
  onPageUpdated,
  onNavigate
}: {
  nonce: string
  webviewRef: RefObject<Electron.WebviewTag | null>
  pageUrl?: string
  documentGeneration: number
  mode: StudioToolMode
  overridesCss: string
  collapsed: readonly CollapsedTargetEdits[]
  threads: readonly CommentThread[]
  onSelect: (element: SelectedElementSnapshot) => void
  onClear: () => void
  onTextCommit: (targetId: string, selector: string, value: string) => void
  onCommentPin: (anchor: CommentAnchor) => void
  onAnchorStatuses: (statuses: Record<string, AnchorStatus>) => void
  /** The page now shows its own version of the watched edits; `unmatched` ones look different. */
  onPageUpdated: (unmatched: readonly string[]) => void
  onNavigate?: () => void
}): {
  resetSelection: () => void
  watchPage: (edits: readonly CollapsedTargetEdits[]) => void
  stopWatchingPage: () => void
} {
  const modeRef = useRef(mode)
  const cssRef = useRef(overridesCss)
  const collapsedRef = useRef(collapsed)
  const threadsRef = useRef(threads)
  const callbacksRef = useRef({
    onSelect,
    onClear,
    onTextCommit,
    onCommentPin,
    onAnchorStatuses,
    onPageUpdated,
    onNavigate
  })
  const prevTextRef = useRef(new Map<string, { previous: string; value: string }>())
  const lastDocGenRef = useRef(documentGeneration)
  const latestDocGenRef = useRef(documentGeneration)
  const lastPathRef = useRef<string | null>(pageUrl ? stripUrlFragment(pageUrl) : null)
  const navigatedAwayRef = useRef(false)
  const navResetPendingRef = useRef(false)

  useLayoutEffect(() => {
    latestDocGenRef.current = documentGeneration
    modeRef.current = mode
    cssRef.current = overridesCss
    collapsedRef.current = collapsed
    threadsRef.current = threads
    callbacksRef.current = {
      onSelect,
      onClear,
      onTextCommit,
      onCommentPin,
      onAnchorStatuses,
      onPageUpdated,
      onNavigate
    }
    if (pageUrl) {
      lastPathRef.current = stripUrlFragment(pageUrl)
    }
  }, [
    collapsed,
    documentGeneration,
    mode,
    onAnchorStatuses,
    onClear,
    onCommentPin,
    onNavigate,
    onPageUpdated,
    onSelect,
    onTextCommit,
    overridesCss,
    pageUrl,
    threads
  ])

  const injectBridge = useCallback(() => {
    const webview = webviewRef.current
    navigatedAwayRef.current = false
    navResetPendingRef.current = false
    execWebviewSafe(webview, buildStudioEditBridgeScript(nonce, modeRef.current))
    if (cssRef.current) {
      execWebviewSafe(webview, buildApplyOverridesScript(cssRef.current))
    }
    const nextText = new Map<string, { previous: string; value: string }>()
    for (const entry of collapsedRef.current) {
      if (entry.text) {
        nextText.set(entry.targetId, entry.text)
        execWebviewSafe(webview, buildApplyTextScript(entry.targetId, entry.text.value))
      }
    }
    prevTextRef.current = nextText
    execWebviewSafe(webview, buildScanAnchorsScript())
  }, [nonce, webviewRef])

  useEffect(() => {
    const webview = webviewRef.current
    if (!webview) {
      return
    }
    const clearPendingOverlayState = (): void => {
      // Zero refs immediately so a fast dom-ready cannot reapply CSS/text from the previous page.
      cssRef.current = ''
      collapsedRef.current = []
      prevTextRef.current.clear()
    }
    const triggerDocumentReset = (url?: string): void => {
      navigatedAwayRef.current = true
      if (typeof url === 'string' && url) {
        lastPathRef.current = stripUrlFragment(url)
      }
      clearPendingOverlayState()
      if (!navResetPendingRef.current) {
        navResetPendingRef.current = true
        callbacksRef.current.onNavigate?.()
      }
    }
    if (documentGeneration !== lastDocGenRef.current) {
      lastDocGenRef.current = documentGeneration
      triggerDocumentReset()
    }
    const handleConsole = (event: Event): void => {
      const message = (event as Electron.ConsoleMessageEvent).message
      if (typeof message !== 'string') {
        return
      }
      const parsed = parseBridgeConsoleMessage(message, nonce)
      if (!parsed) {
        return
      }
      const cb = callbacksRef.current
      if (parsed.type === 'select') {
        cb.onSelect(parsed.element)
      } else if (parsed.type === 'clear') {
        cb.onClear()
      } else if (parsed.type === 'page-updated') {
        cb.onPageUpdated(parsed.unmatched)
      } else if (parsed.type === 'text-commit') {
        cb.onTextCommit(parsed.targetId, parsed.selector, parsed.value)
      } else if (parsed.type === 'comment-pin') {
        cb.onCommentPin(parsed.pin)
      } else if (parsed.type === 'anchors') {
        const next: Record<string, AnchorStatus> = {}
        for (const thread of threadsRef.current) {
          next[thread.id] = resolveAnchorStatus(thread.anchor, parsed.candidates).status
        }
        cb.onAnchorStatuses(next)
      }
    }
    const handleDidStartNavigation = (event: Event): void => {
      const nav = event as Electron.DidStartNavigationEvent
      if (!isPageDocumentNavigationStart(nav)) {
        return
      }
      triggerDocumentReset(typeof nav.url === 'string' ? nav.url : undefined)
    }
    const handleDidNavigate = (event: Event): void => {
      const nav = event as { url?: string; isMainFrame?: boolean }
      if (nav.isMainFrame === false) {
        return
      }
      triggerDocumentReset(nav.url)
    }
    const handleDidNavigateInPage = (event: Event): void => {
      const nav = event as { url?: string; isMainFrame?: boolean }
      if (
        nav.isMainFrame === false ||
        !shouldResetStudioForInPageNavigation(lastPathRef.current, nav.url)
      ) {
        return
      }
      lastPathRef.current = stripUrlFragment(nav.url)
      const saved = Array.from(prevTextRef.current.entries())
      clearPendingOverlayState()
      for (const [targetId, prev] of saved) {
        execWebviewSafe(webview, buildRestoreTextScript(targetId, prev.previous))
      }
      execWebviewSafe(webview, buildDestroyBridgeScript())
      callbacksRef.current.onNavigate?.()
      injectBridge()
    }
    const handleDomReady = (): void => injectBridge()
    webview.addEventListener('console-message', handleConsole)
    webview.addEventListener('did-start-navigation', handleDidStartNavigation)
    webview.addEventListener('did-navigate', handleDidNavigate)
    webview.addEventListener('did-navigate-in-page', handleDidNavigateInPage)
    webview.addEventListener('dom-ready', handleDomReady)
    injectBridge()
    return () => {
      webview.removeEventListener('console-message', handleConsole)
      webview.removeEventListener('did-start-navigation', handleDidStartNavigation)
      webview.removeEventListener('did-navigate', handleDidNavigate)
      webview.removeEventListener('did-navigate-in-page', handleDidNavigateInPage)
      webview.removeEventListener('dom-ready', handleDomReady)
      const saved = Array.from(prevTextRef.current.entries())
      prevTextRef.current.clear()
      if (!navigatedAwayRef.current && latestDocGenRef.current === documentGeneration) {
        for (const [targetId, prev] of saved) {
          execWebviewSafe(webview, buildRestoreTextScript(targetId, prev.previous))
        }
        execWebviewSafe(webview, buildDestroyBridgeScript())
      }
    }
  }, [documentGeneration, injectBridge, nonce, webviewRef])

  useEffect(() => {
    execWebviewSafe(webviewRef.current, buildSetBridgeModeScript(mode))
    if (mode === 'comment') {
      execWebviewSafe(webviewRef.current, buildScanAnchorsScript())
    }
  }, [mode, webviewRef])

  useEffect(() => {
    const webview = webviewRef.current
    execWebviewSafe(webview, buildApplyOverridesScript(overridesCss))
    const nextText = new Map<string, { previous: string; value: string }>()
    for (const entry of collapsed) {
      if (entry.text) {
        nextText.set(entry.targetId, entry.text)
        if (prevTextRef.current.get(entry.targetId)?.value !== entry.text.value) {
          execWebviewSafe(webview, buildApplyTextScript(entry.targetId, entry.text.value))
        }
      }
    }
    for (const [targetId, prev] of prevTextRef.current) {
      if (!nextText.has(targetId)) {
        execWebviewSafe(webview, buildRestoreTextScript(targetId, prev.previous))
      }
    }
    prevTextRef.current = nextText
  }, [collapsed, overridesCss, webviewRef])

  const watchPage = useCallback(
    (edits: readonly CollapsedTargetEdits[]) =>
      execWebviewSafe(webviewRef.current, buildWatchPageScript(edits)),
    [webviewRef]
  )
  const stopWatchingPage = useCallback(
    () => execWebviewSafe(webviewRef.current, buildStopWatchingPageScript()),
    [webviewRef]
  )

  return { resetSelection: injectBridge, watchPage, stopWatchingPage }
}
