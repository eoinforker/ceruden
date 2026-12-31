import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { appStoreActions } from '@/store/actions'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type {
  BrowserAnnotateTool,
  BrowserAnnotateToolSwitch
} from '../browser-pane/annotate/palette/browser-annotate-tool-types'

export type BrowserPaneStudioController = {
  open: boolean
  supported: boolean
  onToggle: (() => void) | undefined
  closeImmediate: () => void
  requestCloseRef: MutableRefObject<(() => void) | null>
}

export function isStudioSupportedRuntime(): boolean {
  return !isWebClientLocation()
}

/**
 * Resolve mutex between Ceruden Studio and Ceruden's native annotate tools (`grab` / `markup`).
 * `suppressedTool` tracks a tool we just asked `toolSwitch.exit()` to tear down while opening
 * Studio so an async teardown frame does not immediately close Studio back down.
 */
export function resolveStudioAnnotateMutex({
  studioOpen,
  activeTool,
  suppressedTool
}: {
  studioOpen: boolean
  activeTool: BrowserAnnotateTool | null
  suppressedTool: BrowserAnnotateTool | null
}): { nextSuppressedTool: BrowserAnnotateTool | null; shouldCloseStudio: boolean } {
  if (activeTool === null || !studioOpen) {
    return { nextSuppressedTool: null, shouldCloseStudio: false }
  }
  if (suppressedTool !== null && activeTool === suppressedTool) {
    return { nextSuppressedTool: suppressedTool, shouldCloseStudio: false }
  }
  return { nextSuppressedTool: null, shouldCloseStudio: true }
}

/** Owns Studio open state, paired-web hiding, and mutual exclusion with Ceruden's grab/markup tools. */
export function useBrowserPaneStudio({
  isActive,
  isBlankTab,
  toolSwitch
}: {
  isActive: boolean
  isBlankTab: boolean
  toolSwitch: Pick<BrowserAnnotateToolSwitch, 'activeTool' | 'exit'>
}): BrowserPaneStudioController {
  const supported = isStudioSupportedRuntime()
  const [state, setState] = useState<{
    open: boolean
    suppressedTool: BrowserAnnotateTool | null
  }>({ open: false, suppressedTool: null })
  const requestCloseRef = useRef<(() => void) | null>(null)
  const { activeTool, exit } = toolSwitch

  let open = state.open
  let suppressedTool = state.suppressedTool
  if (!supported || isBlankTab) {
    open = false
    suppressedTool = null
  } else {
    const transition = resolveStudioAnnotateMutex({
      studioOpen: state.open,
      activeTool,
      suppressedTool: state.suppressedTool
    })
    suppressedTool = transition.nextSuppressedTool
    if (transition.shouldCloseStudio) {
      open = false
    }
  }
  if (open !== state.open || suppressedTool !== state.suppressedTool) {
    setState({ open, suppressedTool })
  }

  const visible = open && isActive
  // Why: first-run tips anchor to the browser toolbar, so they would sit over Studio's tabs.
  useEffect(() => {
    if (!visible) {
      return
    }
    appStoreActions.setContextualToursBlockingSurfaceVisible(true)
    return () => appStoreActions.setContextualToursBlockingSurfaceVisible(false)
  }, [visible])

  const closeImmediate = useCallback(() => {
    setState((prev) =>
      prev.open || prev.suppressedTool !== null ? { open: false, suppressedTool: null } : prev
    )
  }, [])

  const handleToggle = useCallback(() => {
    if (!supported || isBlankTab) {
      return
    }
    if (open) {
      if (requestCloseRef.current) {
        requestCloseRef.current()
        return
      }
      setState({ open: false, suppressedTool: null })
      return
    }
    if (activeTool !== null) {
      exit()
      setState({ open: true, suppressedTool: activeTool })
      return
    }
    setState({ open: true, suppressedTool: null })
  }, [activeTool, exit, isBlankTab, open, supported])

  return {
    open,
    supported,
    onToggle: supported ? handleToggle : undefined,
    closeImmediate,
    requestCloseRef
  }
}
