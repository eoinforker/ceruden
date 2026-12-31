import {
  elementSourceLabel,
  type ElementSource
} from '../../../../shared/browser/element-grab/element-source-label'
import {
  escapeCssAttrValue,
  type CommentThread,
  type ManualEditPatch
} from '../../../../shared/studio'

const SOURCES_PER_REQUEST = 12

export function pickedElementSelector(targetId: string): string {
  return `[data-ceruden-id="${escapeCssAttrValue(targetId)}"]`
}

/** Where each selector's element was written; ones the page can't trace are left out. */
export async function readPickedSources(
  browserPageId: string,
  selectors: readonly string[]
): Promise<Map<string, ElementSource>> {
  const found = new Map<string, ElementSource>()
  for (let at = 0; at < selectors.length; at += SOURCES_PER_REQUEST) {
    const batch = await window.api.browser
      .readElementSources({
        browserPageId,
        selectors: selectors.slice(at, at + SOURCES_PER_REQUEST)
      })
      .catch((): Record<string, ElementSource> => ({}))
    for (const [selector, source] of Object.entries(batch)) {
      found.set(selector, source)
    }
  }
  return found
}

/** Tells the agent which files the edited and commented elements were written in. */
export async function describeStudioElementSources(
  browserPageId: string,
  patches: readonly ManualEditPatch[],
  threads: readonly CommentThread[]
): Promise<string> {
  // An edit is looked up by the element itself; its selector is only what the agent reads.
  const named = new Map([
    ...patches.map((patch) => [pickedElementSelector(patch.targetId), patch.selector] as const),
    ...threads
      .filter((thread) => !thread.resolved && thread.anchor.selector)
      .map((thread) => [thread.anchor.selector, thread.anchor.selector] as const)
  ])
  const sources = await readPickedSources(browserPageId, [...named.keys()])
  const lines = [...sources].map(
    ([selector, found]) =>
      `- ${JSON.stringify(named.get(selector) ?? selector)}: ${elementSourceLabel({
        sourceFile: found.source,
        sameSourceCount: found.sameSourceCount
      })}`
  )
  return lines.length > 0 ? ['## Where these are written', ...lines].join('\n') : ''
}
