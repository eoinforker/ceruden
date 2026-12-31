import type { ElementSource } from '../../../shared/browser/element-grab/element-source-label'
import type { ComparedPageSize } from '../../../shared/browser/page-sizes/compared-page-sizes'
import type { BrowserViewportOverride } from '../../../shared/browser/workspaces/browser-workspace-types'

export type PageSizesApi = {
  /** A picture of the whole page at another size; `restore` is the size it goes back to, `pane` its box on screen. */
  capturePageAtSize: (args: {
    browserPageId: string
    size: ComparedPageSize
    restore: BrowserViewportOverride | null
    pane: { width: number; height: number }
  }) => Promise<string | null>
  /** The file and line behind each selector the page can trace. */
  readElementSources: (args: {
    browserPageId: string
    selectors: string[]
  }) => Promise<Record<string, ElementSource>>
}
