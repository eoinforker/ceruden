import type { BrowserGrabTarget } from './browser-grab-types'

/** The place an element was written, and how many on the page share it. */
export type ElementSource = { source: string; sameSourceCount: number }

/** Where an element is written, warning when one edit there changes several elements at once. */
export function elementSourceLabel(
  target: Pick<BrowserGrabTarget, 'sourceFile' | 'sameSourceCount'>
): string {
  const file = target.sourceFile ?? ''
  return target.sameSourceCount && target.sameSourceCount > 1
    ? `${file} (shared by ${target.sameSourceCount} elements on this page)`
    : file
}
