import { describe, expect, it } from 'vitest'
import { goalAfterUpdate, goalEnded, goalProgress, type AutomationGoal } from './automation-goal'

const goal: AutomationGoal = { outcome: 'main is green', maxChecks: 3, startedAt: 100 }
const run = (createdAt: number, status: 'completed' | 'dispatch_failed' | 'skipped_missed') => ({
  createdAt,
  status
})

describe('a goal never runs past its checks', () => {
  it('counts failed runs, but not skipped ones or those before it started', () => {
    const runs = [
      run(50, 'completed'),
      run(110, 'completed'),
      run(120, 'skipped_missed'),
      run(130, 'dispatch_failed')
    ]
    expect(goalProgress(goal, runs)).toEqual({ used: 2, max: 3, state: 'open' })
    expect(goalEnded(goal, () => [...runs, run(140, 'completed')])).toBe(true)
    expect(goalEnded(undefined, () => runs)).toBe(false)
  })

  it('ends when met, keeps that through later edits, and starts over only when turned back on', () => {
    const met = goalAfterUpdate({ goal, enabled: true }, { goalPatch: { met: 'CI run 9' } }, 200)
    expect(met?.met).toEqual({ at: 200, proof: 'CI run 9' })
    expect(goalAfterUpdate({ goal: met, enabled: false }, {}, 300)).toEqual(met)
    expect(goalAfterUpdate({ goal: met, enabled: false }, { enabled: true }, 400)).toEqual({
      ...goal,
      startedAt: 400
    })
  })

  it('keeps the count when only the limit is raised', () => {
    expect(goalAfterUpdate({ goal, enabled: true }, { goalPatch: { maxChecks: 23 } }, 500)).toEqual(
      { ...goal, maxChecks: 23 }
    )
  })

  it('ends at its spending limit, or when what it spent cannot be told, and goes on when raised', () => {
    const capped = (usd: number, unknown?: true): AutomationGoal => ({
      ...goal,
      maxSpendUsd: 5,
      spent: { usd, at: 150, ...(unknown ? { unknown } : {}) }
    })
    expect(goalEnded(capped(4.99), () => [])).toBe(false)
    expect(goalEnded(capped(5), () => [])).toBe(true)
    expect(goalEnded(capped(1, true), () => [])).toBe(true)
    const raised = goalAfterUpdate(
      { goal: capped(5), enabled: true },
      { goalPatch: { maxSpendUsd: 10 } },
      500
    )
    expect(raised).toEqual({ ...capped(5), maxSpendUsd: 10 })
    expect(goalEnded(raised, () => [])).toBe(false)
    expect(
      goalAfterUpdate({ goal: raised, enabled: true }, { goalPatch: { outcome: 'other' } }, 600)
    ).toEqual({ outcome: 'other', maxChecks: 3, maxSpendUsd: 10, startedAt: 600 })
    expect(
      goalAfterUpdate({ goal: capped(5), enabled: true }, { goalPatch: { maxSpendUsd: null } }, 700)
    ).toEqual(goal)
  })
})
