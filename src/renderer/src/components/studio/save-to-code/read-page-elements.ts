import { z } from 'zod'
import { lazyZodSchema } from '../../../../../shared/schema/lazy-zod-schema'
import type { PageElement } from './plan-studio-save'

const pageElementsSchema = lazyZodSchema(() =>
  z.object({
    remPx: z.number().positive().max(200),
    elements: z.record(z.string(), z.object({ tagName: z.string(), classes: z.string() }))
  })
)

/** Tag and classes of the picked elements as the page has them now. */
export async function readPageElements(
  webview: Electron.WebviewTag,
  targetIds: readonly string[]
): Promise<{ remPx: number; elements: Record<string, PageElement> }> {
  const raw: unknown = await webview.executeJavaScript(
    `(function(){var ids=${JSON.stringify(targetIds)},elements={};
document.querySelectorAll("[data-ceruden-id]").forEach(function(el){var id=el.getAttribute("data-ceruden-id");
if(ids.indexOf(id)>=0)elements[id]={tagName:el.tagName.toLowerCase(),classes:el.getAttribute("class")||""};});
return{remPx:parseFloat(getComputedStyle(document.documentElement).fontSize)||16,elements:elements};})()`,
    false
  )
  return pageElementsSchema.parse(raw)
}
