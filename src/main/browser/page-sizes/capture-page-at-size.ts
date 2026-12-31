import type { WebContents } from 'electron'
import {
  browserViewportPresetToOverride,
  getBrowserViewportPreset
} from '../../../shared/browser/guest-lifecycle/browser-viewport-presets'
import type { ComparedPageSize } from '../../../shared/browser/page-sizes/compared-page-sizes'
import type { BrowserViewportOverride } from '../../../shared/browser/workspaces/browser-workspace-types'
import { errorMessage } from '../../../shared/errors/error-message'
import { captureFullPageScreenshot } from '../cdp/commands/cdp-full-page-screenshot'

type PageSizer = {
  setViewportOverride: (
    browserPageId: string,
    override: BrowserViewportOverride | null
  ) => Promise<boolean>
  holdPaintForCapture: (guestId: number) => () => void
}

const SETTLE_MS = 250

/** Pictures the open page at another size, then puts its own size back, so no second copy ever runs. */
export async function capturePageAtSize(
  manager: PageSizer,
  guest: WebContents,
  browserPageId: string,
  size: ComparedPageSize,
  restore: BrowserViewportOverride | null,
  pane: { width: number; height: number }
): Promise<string | null> {
  const preset = getBrowserViewportPreset(size)
  if (!preset) {
    return null
  }
  try {
    const sized = await manager.setViewportOverride(
      browserPageId,
      browserViewportPresetToOverride(preset)
    )
    if (!sized) {
      return null
    }
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
    const zoom = guest.hostWebContents?.getZoomFactor() ?? 1
    const shot = await captureFullPageScreenshot(
      guest,
      'jpeg',
      () => manager.holdPaintForCapture(guest.id),
      undefined,
      { width: pane.width * zoom, height: pane.height * zoom }
    )
    return `data:image/jpeg;base64,${shot.data}`
  } catch (error) {
    console.warn('[page-sizes] could not picture the page', size, errorMessage(error))
    return null
  } finally {
    await manager.setViewportOverride(browserPageId, restore).catch(() => false)
  }
}
