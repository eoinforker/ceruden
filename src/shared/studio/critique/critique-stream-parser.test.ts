import { describe, expect, it } from 'vitest'
import { createInitialCritiqueState, critiqueReducer } from './reducer'
import {
  createCritiqueStreamParser,
  normalizeCritiquePanelistRole,
  parseCritiqueStreamBlock
} from './critique-stream-parser'

describe('ceruden critique stream parser', () => {
  it('maps designer, engineer, accessibility, copy, product and canonical roles cleanly', () => {
    expect(normalizeCritiquePanelistRole('designer')).toBe('designer')
    expect(normalizeCritiquePanelistRole('engineer')).toBe('critic')
    expect(normalizeCritiquePanelistRole('accessibility')).toBe('a11y')
    expect(normalizeCritiquePanelistRole('copy')).toBe('copy')
    expect(normalizeCritiquePanelistRole('product')).toBe('brand')
    expect(normalizeCritiquePanelistRole('unknown-person')).toBeNull()
  })

  it('parses fenced JSON 5-lane output into CritiqueActions that drive the reducer to shipped', () => {
    const raw = [
      'Here is the critique summary:',
      '```json',
      JSON.stringify({
        round: 1,
        panelists: {
          designer: { score: 9, verdict: 'Clean spacing rhythm', mustFixes: [] },
          engineer: {
            score: 8.8,
            verdict: 'Minimal layout thrash',
            dims: [{ name: 'Perf', score: 9, note: 'No forced reflows' }],
            findings: ['Memoize drawer list rows']
          },
          accessibility: { score: 9.2, verdict: 'Passes AA contrast' },
          copy: { score: 8.6, verdict: 'Direct microcopy' },
          product: { score: 8.9, verdict: 'Clear primary CTA' }
        },
        decision: 'ship',
        summary: 'Ready to ship across all five lanes.'
      }),
      '```'
    ].join('\n')

    const parsed = parseCritiqueStreamBlock(raw, {
      runId: 'run-json-1',
      includeRunStarted: true,
      threshold: 8.5,
      scale: 10
    })

    expect(parsed.hasStructuredData).toBe(true)
    expect(parsed.composite).toBeCloseTo(8.86, 2)

    let state = createInitialCritiqueState()
    for (const action of parsed.actions) {
      state = critiqueReducer(state, action)
    }

    expect(state.phase).toBe('shipped')
    if (state.phase === 'shipped') {
      expect(state.final.status).toBe('shipped')
      expect(state.final.composite).toBeCloseTo(8.86, 2)
      expect(state.rounds).toHaveLength(1)
      expect(state.rounds[0].panelists.critic?.mustFixes).toEqual(['Memoize drawer list rows'])
      expect(state.rounds[0].panelists.a11y?.score).toBe(9.2)
    }
  })

  it('streams incremental Markdown chunks without duplicating emitted events', () => {
    const parser = createCritiqueStreamParser({
      runId: 'run-stream-1',
      includeRunStarted: true,
      threshold: 8.5,
      maxRounds: 1
    })

    const chunk1 = [
      '### Round 1',
      '1. **Designer** — 8.4/10 — Strong hierarchy',
      '- Hierarchy: 8.6/10 — Clear headline scale',
      '2. **Engineer** — 8.0/10 — Good structure',
      '- Must-fix: Tighten mobile padding on checkout card'
    ].join('\n')

    const chunk2 = [
      '\n3. **Accessibility** — 9.0/10 — High contrast',
      '4. **Copy** — 8.5/10 — Clear button verbs',
      '5. **Product** — 8.8/10 — Strong conversion cue',
      '**Verdict**: Continue — Fix mobile card padding'
    ].join('\n')

    const actions1 = parser.push(chunk1)
    const actions2 = parser.push(chunk2)
    const finalActions = parser.finish()

    let state = createInitialCritiqueState()
    for (const action of [...actions1, ...actions2, ...finalActions]) {
      state = critiqueReducer(state, action)
    }

    expect(actions1.length).toBeGreaterThan(0)
    expect(actions2.length).toBeGreaterThan(0)
    expect(state.phase).toBe('shipped')
    if (state.phase === 'shipped') {
      expect(state.rounds[0].panelists.critic?.mustFixes).toEqual([
        'Tighten mobile padding on checkout card'
      ])
      expect(state.rounds[0].panelists.designer?.dims).toHaveLength(1)
      expect(state.final.composite).toBeGreaterThanOrEqual(8.4)
    }
  })
})
