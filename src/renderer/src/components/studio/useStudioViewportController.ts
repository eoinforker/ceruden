import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { BrowserViewportPresetId } from '../../../../shared/browser/workspaces/browser-workspace-types'
import type {
  CommentAnchor,
  SelectedElementSnapshot,
  StudioViewportPreset
} from '../../../../shared/studio'
import { applyStudioViewportPreset, restoreStudioBaseViewport } from './studio-viewport'

export function createDraftAnchorFromSelection(
  selected: SelectedElementSnapshot | null
): CommentAnchor {
  return {
    elementId: selected?.id,
    selector: selected?.selector ?? 'body',
    path: selected?.path ?? 'path-body',
    label: selected?.label,
    textQuote: selected?.text ?? '',
    textPrefix: '',
    textSuffix: '',
    relX: 0.5,
    relY: 0.5,
    rect: selected?.rect
  }
}

/** Manages Studio viewport preset transitions and restores the base browser viewport on unmount. */
export function useStudioViewportController(
  browserPageId: string,
  viewportPresetId: BrowserViewportPresetId | null
): {
  viewport: StudioViewportPreset
  handleViewportChange: (next: StudioViewportPreset) => void
} {
  const [viewport, setViewport] = useState<StudioViewportPreset>('fluid')
  const touchedRef = useRef(false)
  const targetRef = useRef({ browserPageId, viewportPresetId })

  useLayoutEffect(() => {
    targetRef.current = { browserPageId, viewportPresetId }
  }, [browserPageId, viewportPresetId])

  useEffect(
    () => () => {
      if (touchedRef.current) {
        const target = targetRef.current
        restoreStudioBaseViewport(target.browserPageId, target.viewportPresetId)
      }
    },
    []
  )

  const handleViewportChange = useCallback(
    (next: StudioViewportPreset) => {
      setViewport(next)
      touchedRef.current = applyStudioViewportPreset(browserPageId, viewportPresetId, next)
    },
    [browserPageId, viewportPresetId]
  )

  return { viewport, handleViewportChange }
}
