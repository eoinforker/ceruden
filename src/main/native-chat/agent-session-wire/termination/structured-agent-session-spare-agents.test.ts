import { expect, it } from 'vitest'
import { spareAgents, SPARE_AGENT_IDLE_MS } from './structured-agent-session-spare-agents'

type Deps = Parameters<typeof spareAgents>[0]

const NOW = 10_000_000
const HALF_AN_HOUR = 30 * 60_000

/** Chats `c0` (newest) to `c5` (oldest), all idle for longer than a spare agent may be. */
function idleChats(over: Partial<Deps> = {}): Deps {
  const ids = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5']
  const sessions = new Map(ids.map((id) => [id, { child: { phase: 'ready' } }]))
  return {
    sessions: Object.assign(sessions, {
      lastActivityAt: (id: string) => NOW - SPARE_AGENT_IDLE_MS - ids.indexOf(id),
      touch: () => {}
    }) as unknown as Deps['sessions'],
    now: () => NOW,
    hasOpenDispatch: () => false,
    childWorkOpen: () => false,
    ...over
  }
}

it('stops only idle agents past the newest two', () => {
  expect(spareAgents(idleChats(), () => HALF_AN_HOUR)).toEqual(['c2', 'c3', 'c4', 'c5'])
  expect(spareAgents(idleChats({ now: () => NOW - 3 }), () => HALF_AN_HOUR)).toEqual([
    'c3',
    'c4',
    'c5'
  ])
})

it('never stops an agent that is open, working or due to wake itself', () => {
  const deps = idleChats({
    viewed: (id) => id === 'c2',
    mayWakeItself: (id) => id === 'c3',
    childWorkOpen: (id) => id === 'c4',
    hasOpenDispatch: (id) => id === 'c5'
  })
  expect(spareAgents(deps, () => HALF_AN_HOUR)).toEqual([])
})

it('leaves agents alone when the person chose to keep them longer', () => {
  expect(spareAgents(idleChats(), () => null)).toEqual([])
  expect(spareAgents(idleChats(), () => 2 * HALF_AN_HOUR)).toEqual([])
})
