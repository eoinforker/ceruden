import { describe, expect, it } from 'vitest'
import type { SessionSpend } from '../../../shared/backend/backend-service-constants'
import {
  goalAfterUpdate,
  goalEnded,
  type AutomationGoal
} from '../../../shared/automations/automation-goal'
import { GoalSpendWatch, type GoalSpendDeps } from './goal-spend-watch'

type Answer = Partial<SessionSpend> | Error

function rig(options: { runsIn?: 'new' | 'chat'; status?: string; provider?: string } = {}) {
  let goal: AutomationGoal | undefined = {
    outcome: 'main is green',
    maxChecks: 20,
    maxSpendUsd: 5,
    startedAt: 100
  }
  let answer: Answer = { costUsd: 1 }
  const stopped: string[] = []
  const deps = {
    store: {
      listAutomations: () => [
        { id: 'a', enabled: true, goal, bot: { runsIn: options.runsIn ?? 'new' } }
      ],
      listAutomationRuns: () => [
        { id: 'old', createdAt: 50, startedAt: 50, status: 'completed', chatSessionId: 'before' },
        {
          id: 'r',
          createdAt: 110,
          startedAt: 120,
          status: options.status ?? 'dispatched',
          chatSessionId: 'chat',
          usage: options.status ? { collectedAt: 200 } : null
        }
      ],
      updateAutomation: (_id: string, updates: Parameters<typeof goalAfterUpdate>[1]) => {
        goal = goalAfterUpdate({ goal, enabled: true }, updates, 300)
        return { goal }
      }
    },
    claude: {
      getSessionSpend: async ({ sessions }: { sessions: { id: string }[] }) => {
        if (answer instanceof Error) {
          throw answer
        }
        const spend = { found: true, costUsd: 0, unpriced: false, ...answer }
        return sessions.map(({ id }) => (id === 'claude-chat' ? spend : { ...spend, costUsd: 99 }))
      }
    },
    codex: null,
    recordOf: (id: string) => ({
      provider: options.provider ?? 'claude',
      providerHandleChain: [{ handle: { nativeId: `claude-${id}` } }]
    }),
    stopTurn: async (id: string) => stopped.push(id),
    onChanged: () => {}
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the watch reads only the fields given here.
  const watch = new GoalSpendWatch(deps as unknown as GoalSpendDeps)
  return {
    watch,
    stopped,
    answerWith: (next: Answer) => (answer = next),
    ended: async () => goalEnded(await watch.measure('a'), () => [])
  }
}

describe('a goal’s spending limit', () => {
  it('stops the working agent once it is reached, and not before', async () => {
    const r = rig()
    await r.watch.stopOverspent()
    expect(r.stopped).toEqual([])
    r.answerWith({ costUsd: 5.2 })
    await r.watch.stopOverspent()
    expect(r.stopped).toEqual(['chat'])
    await expect(r.watch.assertMoneyLeft('a')).rejects.toThrow('spending limit')
  })

  it('never stops a chat the bot shares with its owner, but starts no further check', async () => {
    const r = rig({ runsIn: 'chat' })
    r.answerWith({ costUsd: 6 })
    await r.watch.stopOverspent()
    expect(r.stopped).toEqual([])
    expect(await r.ended()).toBe(true)
  })

  it('ends the goal when its spending cannot be told', async () => {
    const failed = rig()
    failed.answerWith(new Error('usage process is down'))
    expect(await failed.ended()).toBe(true)
    failed.answerWith({ costUsd: 1 })
    expect(await failed.ended()).toBe(false)

    const unpriced = rig()
    unpriced.answerWith({ unpriced: true })
    expect(await unpriced.ended()).toBe(true)
    // Already unreadable once above, so the agent still at work is stopped too.
    await unpriced.watch.stopOverspent()
    expect(unpriced.stopped).toEqual(['chat'])

    expect(await rig({ provider: 'cursor' }).ended()).toBe(true)

    const lost = rig({ status: 'completed' })
    lost.answerWith({ found: false })
    expect(await lost.ended()).toBe(true)
  })
})
