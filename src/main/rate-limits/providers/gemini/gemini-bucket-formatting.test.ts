import { describe, expect, it } from 'vitest'
import { buildRateLimitBucket, deduplicateBuckets } from './gemini-bucket-formatting'

describe('gemini-bucket-formatting', () => {
  it('uses windowMinutes 0 for unknown quota duration and clamps usage percent', () => {
    const reset = '2026-12-19T00:00:00Z'
    expect(
      buildRateLimitBucket({ modelId: 'gemini-3.1-pro', remainingFraction: 0.75, resetTime: reset })
    ).toEqual({
      name: '3.1 Pro',
      usedPercent: 25,
      windowMinutes: 0,
      resetsAt: Date.parse(reset),
      resetDescription: null
    })
    expect(
      buildRateLimitBucket({
        modelId: 'gemini-3.1-flash',
        remainingFraction: 1.4,
        resetTime: 'bad'
      })
    ).toMatchObject({ usedPercent: 0, windowMinutes: 0, resetsAt: null })
  })

  it('keeps distinct 0%-used models sharing a reset while merging aliases and keeping higher usage', () => {
    const reset = '2026-12-19T00:00:00Z'
    const mk = (modelId: string, remainingFraction: number, resetTime = reset) => ({
      ...buildRateLimitBucket({ modelId, remainingFraction, resetTime }),
      modelId
    })

    const deduped = deduplicateBuckets([
      mk('gemini-3.1-pro', 1),
      mk('gemini-3.1-flash', 1),
      mk('gemini-experimental', 1),
      mk('gemini-exp', 1),
      mk('gemini-2.5-pro', 1),
      mk('gemini-2.5-pro', 0.4),
      mk('gemini-2.5-pro', 0.9, '2026-12-20T00:00:00Z')
    ])

    expect(
      deduped.map(({ name, usedPercent, resetsAt }) => ({ name, usedPercent, resetsAt }))
    ).toEqual([
      { name: '3.1 Pro', usedPercent: 0, resetsAt: Date.parse(reset) },
      { name: '3.1 Flash', usedPercent: 0, resetsAt: Date.parse(reset) },
      { name: 'Exp', usedPercent: 0, resetsAt: Date.parse(reset) },
      { name: 'Pro', usedPercent: 60, resetsAt: Date.parse(reset) },
      { name: 'Pro', usedPercent: 10, resetsAt: Date.parse('2026-12-20T00:00:00Z') }
    ])
  })

  it('handles Object.prototype model IDs, NaN usage, and zero/negative reset times safely', () => {
    expect(
      buildRateLimitBucket({
        modelId: 'toString',
        remainingFraction: Number.NaN,
        resetTime: '1970-01-01T00:00:00Z'
      })
    ).toEqual({
      name: 'ToString',
      usedPercent: 0,
      windowMinutes: 0,
      resetsAt: null,
      resetDescription: null
    })
    expect(
      buildRateLimitBucket({
        modelId: 'gemini-3.1-pro',
        remainingFraction: 0.5,
        resetTime: '0001-01-01T00:00:00Z'
      }).resetsAt
    ).toBeNull()

    const deduped = deduplicateBuckets([
      {
        modelId: 'toString',
        name: 'ToString',
        usedPercent: Number.NaN,
        windowMinutes: 0,
        resetsAt: null,
        resetDescription: null
      },
      {
        modelId: 'tostring',
        name: 'ToString',
        usedPercent: 50,
        windowMinutes: 0,
        resetsAt: null,
        resetDescription: null
      }
    ])
    expect(deduped).toEqual([
      {
        name: 'ToString',
        usedPercent: 50,
        windowMinutes: 0,
        resetsAt: null,
        resetDescription: null
      }
    ])
  })
})
