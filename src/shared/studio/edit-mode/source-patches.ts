// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import {
  camelToKebab,
  escapeCssAttrValue,
  sanitizeCssSelector,
  sanitizeCssValue,
  sanitizeStyleMap
} from './css-sanitize'
import { buildSourcePatchDiffFromCollapsed, type SourcePatchDiffBundle } from './source-patch-diff'
import { formatCollapsedEditsForAgent } from './source-patch-format'
import {
  buildBeforeAfterSummaryFromCollapsed,
  type BeforeAfterSummary,
  type StudioVisualSnapshot
} from './source-patch-snapshots'
import {
  isManualEditStyleProp,
  type ManualEditHistory,
  type ManualEditPatch,
  type ManualEditStyleProp,
  type ManualEditStyles
} from './types'

export { camelToKebab, escapeCssAttrValue, sanitizeCssSelector, sanitizeCssValue, sanitizeStyleMap }
export {
  mapCssPropToTailwind,
  type SourcePatchDiffBundle,
  type SourcePatchTargetDiff
} from './source-patch-diff'
export {
  createSnapshotStack,
  pushSnapshot,
  redoSnapshot,
  undoSnapshot,
  type BeforeAfterSummary,
  type StudioSnapshotStack,
  type StudioVisualSnapshot
} from './source-patch-snapshots'

export const STUDIO_OVERRIDES_STYLE_ID = 'ceruden-manual-edit-overrides'

const MAX_HISTORY_DEPTH = 100
let patchCounter = 0

function nextPatchId(): string {
  patchCounter += 1
  return `patch-${patchCounter}`
}

export function buildStylePatch(input: {
  targetId: string
  selector: string
  label: string
  styles: Partial<ManualEditStyles>
  createdAt?: number
}): ManualEditPatch {
  return {
    id: nextPatchId(),
    kind: 'set-style',
    targetId: input.targetId,
    selector: input.selector,
    label: input.label,
    styles: sanitizeStyleMap(input.styles),
    createdAt: input.createdAt ?? Date.now()
  }
}

export function buildTextPatch(input: {
  targetId: string
  selector: string
  label: string
  previousText: string
  value: string
  createdAt?: number
}): ManualEditPatch {
  return {
    id: nextPatchId(),
    kind: 'set-text',
    targetId: input.targetId,
    selector: input.selector,
    label: input.label,
    previousText: input.previousText,
    value: input.value,
    createdAt: input.createdAt ?? Date.now()
  }
}

export function buildResetElementPatch(input: {
  targetId: string
  selector: string
  label: string
  createdAt?: number
}): ManualEditPatch {
  return {
    id: nextPatchId(),
    kind: 'reset-element',
    targetId: input.targetId,
    selector: input.selector,
    label: input.label,
    createdAt: input.createdAt ?? Date.now()
  }
}

export function createManualEditHistory(initial: ManualEditPatch[] = []): ManualEditHistory {
  return { past: [], present: initial.slice(), future: [] }
}

export function pushEditPatch(
  history: ManualEditHistory,
  patch: ManualEditPatch
): ManualEditHistory {
  if (patch.kind === 'set-style' && Object.keys(patch.styles).length === 0) {
    return history
  }
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_DEPTH),
    present: [...history.present, patch],
    future: []
  }
}

export function undoEditPatch(history: ManualEditHistory): ManualEditHistory {
  const previous = history.past.at(-1)
  if (!previous) {
    return history
  }
  return {
    past: history.past.slice(0, -1),
    present: previous.slice(),
    future: [history.present, ...history.future].slice(0, MAX_HISTORY_DEPTH)
  }
}

export function redoEditPatch(history: ManualEditHistory): ManualEditHistory {
  if (history.future.length === 0) {
    return history
  }
  const [next, ...rest] = history.future
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_DEPTH),
    present: next.slice(),
    future: rest
  }
}

export function clearEditHistory(history: ManualEditHistory): ManualEditHistory {
  if (history.present.length === 0) {
    return history
  }
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY_DEPTH),
    present: [],
    future: []
  }
}

export type CollapsedTargetEdits = {
  targetId: string
  selector: string
  label: string
  styles: Partial<Record<ManualEditStyleProp, string>>
  text?: { previous: string; value: string }
}

/** Deterministically merge a patch log into per-target effective style/text edits. */
export function collapsePatchesByTarget(
  patches: readonly ManualEditPatch[]
): CollapsedTargetEdits[] {
  const byTarget = new Map<string, CollapsedTargetEdits>()
  for (const patch of patches) {
    if (patch.kind === 'reset-element') {
      byTarget.delete(patch.targetId)
      continue
    }
    let entry = byTarget.get(patch.targetId)
    if (!entry) {
      entry = { targetId: patch.targetId, selector: patch.selector, label: patch.label, styles: {} }
      byTarget.set(patch.targetId, entry)
    } else {
      entry.selector = patch.selector || entry.selector
      entry.label = patch.label || entry.label
    }
    if (patch.kind === 'set-style') {
      for (const [key, rawValue] of Object.entries(patch.styles)) {
        if (!isManualEditStyleProp(key) || typeof rawValue !== 'string') {
          continue
        }
        if (rawValue === '') {
          delete entry.styles[key]
          continue
        }
        const safe = sanitizeCssValue(rawValue)
        if (safe !== null) {
          entry.styles[key] = safe
        }
      }
    } else if (patch.kind === 'set-text') {
      const previous = entry.text ? entry.text.previous : patch.previousText
      if (patch.value === previous) {
        delete entry.text
      } else {
        entry.text = { previous, value: patch.value }
      }
    }
    if (Object.keys(entry.styles).length === 0 && !entry.text) {
      byTarget.delete(patch.targetId)
    }
  }
  return Array.from(byTarget.values()).sort((a, b) => a.targetId.localeCompare(b.targetId))
}

function collectRules(
  patches: readonly ManualEditPatch[],
  selectorFor: (entry: CollapsedTargetEdits) => string | null,
  suffix: string
): string {
  const blocks: string[] = []
  for (const entry of collapsePatchesByTarget(patches)) {
    const declarations = Object.entries(entry.styles)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([prop, value]) => {
        const safe = sanitizeCssValue(value)
        return safe ? `  ${camelToKebab(prop)}: ${safe}${suffix};` : ''
      })
      .filter(Boolean)
    const selector = declarations.length > 0 ? selectorFor(entry) : null
    if (selector) {
      blocks.push(`${selector} {\n${declarations.join('\n')}\n}`)
    }
  }
  return blocks.join('\n\n')
}

/** Preview CSS for `#ceruden-manual-edit-overrides`: it touches the picked elements and no lookalikes. */
export function buildRuntimeOverridesCss(patches: readonly ManualEditPatch[]): string {
  return collectRules(
    patches,
    (entry) => {
      const safeId = escapeCssAttrValue(entry.targetId.trim())
      return safeId ? `[data-ceruden-id="${safeId}"]` : null
    },
    ' !important'
  )
}

/** The same edits as CSS a person can paste: page selectors, no preview-only ids. */
export function buildStudioStylesheet(patches: readonly ManualEditPatch[]): string {
  return collectRules(patches, (entry) => sanitizeCssSelector(entry.selector), '')
}

export function countPendingEdits(patches: readonly ManualEditPatch[]): number {
  let count = 0
  for (const entry of collapsePatchesByTarget(patches)) {
    count += Object.keys(entry.styles).length + (entry.text ? 1 : 0)
  }
  return count
}

export function formatEditPatchesForAgent(
  patches: readonly ManualEditPatch[],
  pageUrl: string
): string {
  return formatCollapsedEditsForAgent(collapsePatchesByTarget(patches), pageUrl)
}

export function buildSourcePatchDiff(
  patches: readonly ManualEditPatch[],
  options: {
    pageUrl?: string
    baselineStylesByTarget?: Readonly<Record<string, Partial<ManualEditStyles>>>
  } = {}
): SourcePatchDiffBundle {
  return buildSourcePatchDiffFromCollapsed(
    collapsePatchesByTarget(patches),
    buildStudioStylesheet(patches),
    options
  )
}

export function buildBeforeAfterSummary(
  before: StudioVisualSnapshot | null,
  after: StudioVisualSnapshot | null
): BeforeAfterSummary {
  const afterPatches = after?.patches ?? []
  const collapsed = collapsePatchesByTarget(afterPatches)
  const diff = buildSourcePatchDiff(afterPatches)
  return buildBeforeAfterSummaryFromCollapsed(before, after, collapsed, diff.combinedUnifiedDiff)
}
