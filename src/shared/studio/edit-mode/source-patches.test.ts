import { describe, expect, it } from 'vitest'
import {
  buildBeforeAfterSummary,
  buildRuntimeOverridesCss,
  buildSourcePatchDiff,
  buildStylePatch,
  buildTextPatch,
  createSnapshotStack,
  mapCssPropToTailwind,
  pushSnapshot,
  redoSnapshot,
  undoSnapshot
} from './source-patches'

describe('ceruden studio source-patch diff builder & non-git snapshot stack', () => {
  it('maps curated CSS style declarations deterministically to Tailwind v4 classes', () => {
    expect(mapCssPropToTailwind('display', 'flex')).toBe('flex')
    expect(mapCssPropToTailwind('flexDirection', 'column')).toBe('flex-col')
    expect(mapCssPropToTailwind('padding', '16px')).toBe('p-4')
    expect(mapCssPropToTailwind('gap', '12px')).toBe('gap-3')
    expect(mapCssPropToTailwind('borderRadius', '999px')).toBe('rounded-full')
    expect(mapCssPropToTailwind('borderRadius', '14px')).toBe('rounded-[14px]')
    expect(mapCssPropToTailwind('fontWeight', '600')).toBe('font-semibold')
    expect(mapCssPropToTailwind('opacity', '0.5')).toBe('opacity-50')
  })

  it('builds deterministic CSS/Tailwind unified diffs including baseline before-lines and text changes', () => {
    const patches = [
      buildStylePatch({
        targetId: 'path-0-1',
        selector: 'button.primary',
        label: 'Primary CTA',
        styles: { padding: '16px', borderRadius: '12px', fontWeight: '600' }
      }),
      buildTextPatch({
        targetId: 'path-0-1',
        selector: 'button.primary',
        label: 'Primary CTA',
        previousText: 'Submit',
        value: 'Save changes'
      })
    ]

    const bundle = buildSourcePatchDiff(patches, {
      pageUrl: 'http://localhost:5173/checkout',
      baselineStylesByTarget: {
        'path-0-1': { borderRadius: '4px' }
      }
    })

    expect(bundle.patchCount).toBe(4)
    expect(bundle.targets).toHaveLength(1)
    expect(bundle.suggestedTailwindClasses).toEqual(
      expect.arrayContaining(['p-4', 'rounded-xl', 'font-semibold'])
    )
    expect(bundle.combinedUnifiedDiff).toContain('--- a/button.primary')
    expect(bundle.combinedUnifiedDiff).toContain('- border-radius: 4px;')
    expect(bundle.combinedUnifiedDiff).toContain('+ border-radius: 12px;')
    expect(bundle.combinedUnifiedDiff).toContain('- text: "Submit"')
    expect(bundle.combinedUnifiedDiff).toContain('+ text: "Save changes"')
  })

  it('manages non-git visual snapshots with undo, redo, and Before/After summary', () => {
    let stack = createSnapshotStack()
    const basePatches = [
      buildStylePatch({
        targetId: 'path-0',
        selector: 'h1.hero',
        label: 'Hero Heading',
        styles: { fontSize: '36px' }
      })
    ]
    const nextPatches = [
      ...basePatches,
      buildStylePatch({
        targetId: 'path-0',
        selector: 'h1.hero',
        label: 'Hero Heading',
        styles: { letterSpacing: '-0.02em' }
      })
    ]

    stack = pushSnapshot(stack, {
      id: 's1',
      label: 'Baseline pass',
      patches: basePatches,
      overridesCss: buildRuntimeOverridesCss(basePatches)
    })
    stack = pushSnapshot(stack, {
      id: 's2',
      label: 'Tighter tracking',
      patches: nextPatches,
      overridesCss: buildRuntimeOverridesCss(nextPatches)
    })

    expect(stack.present?.id).toBe('s2')
    expect(stack.past).toHaveLength(1)

    const summary = buildBeforeAfterSummary(stack.past[0], stack.present)
    expect(summary.hasChanges).toBe(true)
    expect(summary.beforeLabel).toBe('Baseline pass')
    expect(summary.afterLabel).toBe('Tighter tracking')
    expect(summary.styleChangeCount).toBe(2)
    expect(summary.diffPreview).toContain('letter-spacing: -0.02em;')

    const undone = undoSnapshot(stack)
    expect(undone.present?.id).toBe('s1')
    expect(undone.future).toHaveLength(1)

    const redone = redoSnapshot(undone)
    expect(redone.present?.id).toBe('s2')
  })
})
