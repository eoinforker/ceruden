import { describe, expect, it } from 'vitest'
import type { CommentThread } from '../comments/types'
import { createInitialCritiqueState, critiqueReducer } from '../critique/reducer'
import { buildStylePatch } from '../edit-mode/source-patches'
import {
  approveDesignMemoryProposal,
  dismissDesignMemoryProposal,
  distillDesignMemoryProposals,
  extractSignalsFromCommentThreads,
  extractSignalsFromCritiqueState,
  extractSignalsFromStudioEdits,
  formatApprovedRulesMarkdown
} from './design-memory-distiller'

describe('ceruden design-memory distiller', () => {
  it('distills repeated edits, critique notes, and comments into pending-only proposals', () => {
    const patches = [
      buildStylePatch({
        targetId: 'path-0-1',
        selector: 'button.save',
        label: 'Save button',
        styles: { borderRadius: '12px' },
        createdAt: 100
      }),
      buildStylePatch({
        targetId: 'path-0-2',
        selector: 'button.cancel',
        label: 'Cancel button',
        styles: { borderRadius: '12px' },
        createdAt: 200
      })
    ]

    let critique = createInitialCritiqueState()
    critique = critiqueReducer(critique, {
      type: 'run_started',
      runId: 'r1',
      cast: ['a11y', 'copy'],
      maxRounds: 1,
      threshold: 8.5,
      scale: 10
    })
    critique = critiqueReducer(critique, {
      type: 'panelist_must_fix',
      runId: 'r1',
      round: 1,
      role: 'a11y',
      text: 'Improve WCAG contrast on secondary badge text'
    })

    const threads: CommentThread[] = [
      {
        id: 't1',
        workspaceId: 'ws-1',
        pageUrl: 'http://localhost:5173',
        number: 1,
        anchor: {
          selector: 'span.badge',
          path: 'path-1',
          textQuote: 'Beta',
          textPrefix: '',
          textSuffix: '',
          relX: 0.5,
          relY: 0.5
        },
        status: 'anchored',
        body: 'Needs better accessibility contrast and clear focus ring.',
        author: 'You',
        resolved: false,
        replies: [],
        createdAt: 300,
        updatedAt: 300
      }
    ]

    const signals = [
      ...extractSignalsFromStudioEdits(patches),
      ...extractSignalsFromCritiqueState(critique, 250),
      ...extractSignalsFromCommentThreads(threads)
    ]

    const proposals = distillDesignMemoryProposals(signals, { targetFile: 'DESIGN.md', now: 400 })
    expect(proposals).toHaveLength(2)
    // Proposals MUST never be auto-approved
    expect(proposals.every((p) => p.status === 'pending')).toBe(true)
    expect(formatApprovedRulesMarkdown(proposals)).toBe('')

    const approved = approveDesignMemoryProposal(proposals, proposals[0].id)
    const dismissed = dismissDesignMemoryProposal(approved, proposals[1].id)
    expect(dismissed.filter((p) => p.status === 'approved')).toHaveLength(1)
    expect(dismissed.filter((p) => p.status === 'dismissed')).toHaveLength(1)

    const markdown = formatApprovedRulesMarkdown(dismissed, 'DESIGN.md')
    expect(markdown).toContain('## Ceruden Design Memory (DESIGN.md)')
    expect(markdown).toContain(proposals[0].title)
    expect(markdown).not.toContain(proposals[1].title)
  })

  it('skips proposals already present in existingRuleTexts', () => {
    const patches = [
      buildStylePatch({ targetId: 'a', selector: 'div.a', label: 'A', styles: { gap: '16px' } }),
      buildStylePatch({ targetId: 'b', selector: 'div.b', label: 'B', styles: { gap: '16px' } })
    ]
    const signals = extractSignalsFromStudioEdits(patches)
    const fresh = distillDesignMemoryProposals(signals)
    expect(fresh).toHaveLength(1)

    const deduped = distillDesignMemoryProposals(signals, {
      existingRuleTexts: [fresh[0].ruleText]
    })
    expect(deduped).toHaveLength(0)
  })
})
