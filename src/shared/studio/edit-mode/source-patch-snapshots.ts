import type { CollapsedTargetEdits } from './source-patches'
import type { ManualEditPatch } from './types'

export type StudioVisualSnapshot = {
  id: string
  label: string
  createdAt: number
  patches: ManualEditPatch[]
  overridesCss: string
  beforeImageUrl?: string | null
  afterImageUrl?: string | null
}

export type StudioSnapshotStack = {
  past: StudioVisualSnapshot[]
  present: StudioVisualSnapshot | null
  future: StudioVisualSnapshot[]
  maxDepth: number
}

export type BeforeAfterSummary = {
  hasChanges: boolean
  beforeLabel: string
  afterLabel: string
  targetCount: number
  styleChangeCount: number
  textChangeCount: number
  highlights: string[]
  diffPreview: string
}

let snapshotCounter = 0

export function createSnapshotStack(
  initial: StudioVisualSnapshot | null = null,
  maxDepth = 50
): StudioSnapshotStack {
  return {
    past: [],
    present: initial,
    future: [],
    maxDepth: Math.max(1, Math.round(maxDepth))
  }
}

/** Push a non-git visual snapshot onto the Studio undo/redo stack. */
export function pushSnapshot(
  stack: StudioSnapshotStack,
  input: {
    label: string
    patches: readonly ManualEditPatch[]
    overridesCss: string
    beforeImageUrl?: string | null
    afterImageUrl?: string | null
    createdAt?: number
    id?: string
  }
): StudioSnapshotStack {
  snapshotCounter += 1
  const snapshot: StudioVisualSnapshot = {
    id: input.id?.trim() || `snap-${snapshotCounter}`,
    label: input.label.trim() || `Snapshot ${snapshotCounter}`,
    createdAt: input.createdAt ?? Date.now(),
    patches: input.patches.slice(),
    overridesCss: input.overridesCss,
    beforeImageUrl: input.beforeImageUrl ?? null,
    afterImageUrl: input.afterImageUrl ?? null
  }
  const past = stack.present
    ? [...stack.past, stack.present].slice(-stack.maxDepth)
    : [...stack.past]
  return { ...stack, past, present: snapshot, future: [] }
}

/** Step backward through non-git visual snapshots. */
export function undoSnapshot(stack: StudioSnapshotStack): StudioSnapshotStack {
  const prev = stack.past.at(-1)
  if (!prev) {
    return stack
  }
  const future = stack.present
    ? [stack.present, ...stack.future].slice(0, stack.maxDepth)
    : [...stack.future]
  return { ...stack, past: stack.past.slice(0, -1), present: prev, future }
}

/** Step forward through non-git visual snapshots. */
export function redoSnapshot(stack: StudioSnapshotStack): StudioSnapshotStack {
  const next = stack.future[0]
  if (!next) {
    return stack
  }
  const past = stack.present
    ? [...stack.past, stack.present].slice(-stack.maxDepth)
    : [...stack.past]
  return { ...stack, past, present: next, future: stack.future.slice(1) }
}

/** Build a human-readable Before/After visual comparison summary between two snapshots. */
export function buildBeforeAfterSummaryFromCollapsed(
  before: StudioVisualSnapshot | null,
  after: StudioVisualSnapshot | null,
  afterCollapsed: readonly CollapsedTargetEdits[],
  diffPreview: string
): BeforeAfterSummary {
  let styleChangeCount = 0
  let textChangeCount = 0
  const highlights: string[] = []
  for (const entry of afterCollapsed) {
    const props = Object.keys(entry.styles)
    styleChangeCount += props.length
    if (entry.text) {
      textChangeCount += 1
    }
    const summaryParts: string[] = []
    if (props.length > 0) {
      summaryParts.push(`${props.length} style${props.length === 1 ? '' : 's'}`)
    }
    if (entry.text) {
      summaryParts.push('copy updated')
    }
    highlights.push(`${entry.label || entry.selector}: ${summaryParts.join(', ')}`)
  }
  const beforeCss = before?.overridesCss ?? ''
  const afterCss = after?.overridesCss ?? ''
  return {
    hasChanges: beforeCss !== afterCss || styleChangeCount > 0 || textChangeCount > 0,
    beforeLabel: before?.label ?? 'Original',
    afterLabel: after?.label ?? 'Current',
    targetCount: afterCollapsed.length,
    styleChangeCount,
    textChangeCount,
    highlights: highlights.slice(0, 8),
    diffPreview
  }
}
