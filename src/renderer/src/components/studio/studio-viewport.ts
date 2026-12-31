import { getBrowserViewportPreset } from '../../../../shared/browser/guest-lifecycle/browser-viewport-presets'
import type { BrowserViewportPresetId } from '../../../../shared/browser/workspaces/browser-workspace-types'
import { STUDIO_VIEWPORT_PRESETS, type StudioViewportPreset } from '../../../../shared/studio'
import { setBrowserPageViewportPresetSize } from '../browser-pane/host-guest/viewport/browser-page-viewport'

export function restoreStudioBaseViewport(
  browserPageId: string,
  viewportPresetId: BrowserViewportPresetId | null
): void {
  const base = getBrowserViewportPreset(viewportPresetId)
  setBrowserPageViewportPresetSize(
    browserPageId,
    base ? { width: base.width, height: base.height } : null
  )
  const override = base
    ? {
        width: base.width,
        height: base.height,
        deviceScaleFactor: base.deviceScaleFactor,
        mobile: base.mobile
      }
    : null
  void window.api?.browser?.setViewportOverride?.({ browserPageId, override }).catch(() => {})
}

export function applyStudioViewportPreset(
  browserPageId: string,
  viewportPresetId: BrowserViewportPresetId | null,
  next: StudioViewportPreset
): boolean {
  const dims = STUDIO_VIEWPORT_PRESETS[next]
  if (dims) {
    setBrowserPageViewportPresetSize(browserPageId, { width: dims.width, height: dims.height })
    void window.api?.browser
      ?.setViewportOverride?.({ browserPageId, override: dims })
      .catch(() => {})
    return true
  }
  restoreStudioBaseViewport(browserPageId, viewportPresetId)
  return false
}
