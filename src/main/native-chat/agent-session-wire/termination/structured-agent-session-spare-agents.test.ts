import { afterEach, expect, it, vi } from 'vitest'
import {
  hasAnyLiveSpareAgentChild,
  MAX_UNVIEWED_IDLE_AGENTS,
  notifySpareAgentsBackendWorkersIdle,
  setSpareAgentsAllIdleHook,
  spareAgents,
  SPARE_AGENT_IDLE_MS,
  StructuredAgentSessionSpareAgentStop,
  VIEWED_IDLE_AGENT_MS
} from './structured-agent-session-spare-agents'

afterEach(() => {
  setSpareAgentsAllIdleHook(null)
  vi.useRealTimers()
})

type Deps = Parameters<typeof spareAgents>[0]

const NOW = 10_000_000
const HALF_AN_HOUR = 30 * 60_000

/** Chats `c0` (newest) to `c5` (oldest), all idle for longer than an unviewed spare agent may be. */
function idleChats(over: Partial<Deps> = {}): Deps {
  const ids = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5']
  const sessions = new Map(ids.map((id) => [id, { child: { phase: 'ready' } }]))
  return {
    sessions: Object.assign(sessions, {
      lastActivityAt: (id: string) => NOW - SPARE_AGENT_IDLE_MS - ids.indexOf(id)
    }),
    now: () => NOW,
    hasOpenDispatch: () => false,
    childWorkOpen: () => false,
    ...over
  }
}

it('stops unviewed idle agents past SPARE_AGENT_IDLE_MS and caps live unviewed idle agents immediately', () => {
  expect(MAX_UNVIEWED_IDLE_AGENTS).toBe(2)
  expect(spareAgents(idleChats(), () => HALF_AN_HOUR)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5'])
  // Within SPARE_AGENT_IDLE_MS, only the two newest unviewed idle agents (`c0`, `c1`) stay warm.
  expect(spareAgents(idleChats({ now: () => NOW - 3 }), () => HALF_AN_HOUR)).toEqual([
    'c2',
    'c3',
    'c4',
    'c5'
  ])
})

it('gives a viewed chat extra grace before retiring it, and never stops working or self-waking agents', () => {
  const deps = idleChats({
    viewed: (id) => id === 'c2',
    mayWakeItself: (id) => id === 'c3',
    childWorkOpen: (id) => id === 'c4',
    hasOpenDispatch: (id) => id === 'c5'
  })
  expect(spareAgents(deps, () => HALF_AN_HOUR)).toEqual(['c0', 'c1'])
  expect(
    spareAgents(
      { ...deps, now: () => NOW + (VIEWED_IDLE_AGENT_MS - SPARE_AGENT_IDLE_MS) },
      () => HALF_AN_HOUR
    )
  ).toEqual(['c0', 'c1', 'c2'])
})

it('leaves agents alone when the person chose to keep them longer', () => {
  expect(spareAgents(idleChats(), () => null)).toEqual([])
  expect(spareAgents(idleChats(), () => 2 * HALF_AN_HOUR)).toEqual([])
})

it('fires the all-idle hook on agent retirement and post-worker idle only when no live children remain', async () => {
  vi.useFakeTimers()
  const onAllIdle = vi.fn()
  setSpareAgentsAllIdleHook(onAllIdle)
  const sessions = new Map<string, { child: { phase: string } | null }>([
    ['c0', { child: { phase: 'ready' } }]
  ])
  const stopper = new StructuredAgentSessionSpareAgentStop(
    {
      sessions: Object.assign(sessions, {
        lastActivityAt: () => NOW - SPARE_AGENT_IDLE_MS
      }),
      now: () => NOW,
      hasOpenDispatch: () => false,
      childWorkOpen: () => false,
      isDisposed: () => false,
      logger: { warn: vi.fn(), error: vi.fn() }
    },
    {
      idleWindow: () => HALF_AN_HOUR,
      stop: async (id) => {
        sessions.delete(id)
      }
    }
  )

  notifySpareAgentsBackendWorkersIdle()
  expect(onAllIdle).not.toHaveBeenCalled()

  stopper.watch()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(onAllIdle).toHaveBeenCalledTimes(1)

  notifySpareAgentsBackendWorkersIdle()
  expect(onAllIdle).toHaveBeenCalledTimes(2)
  stopper.dispose()
})

it('closes unviewed idle childless conversations once and avoids busy-looping on unclosable ones', async () => {
  vi.useFakeTimers()
  const stop = vi.fn(async (id: string) => {
    if (id === 'closable') {
      sessions.delete(id)
    }
  })
  const sessions = new Map<string, { child: { phase: string } | null }>([
    ['closable', { child: null }],
    ['held', { child: null }]
  ])
  const stopper = new StructuredAgentSessionSpareAgentStop(
    {
      sessions: Object.assign(sessions, {
        lastActivityAt: () => NOW - SPARE_AGENT_IDLE_MS
      }),
      now: () => NOW,
      hasOpenDispatch: () => false,
      childWorkOpen: () => false,
      isDisposed: () => false,
      logger: { warn: vi.fn(), error: vi.fn() }
    },
    {
      idleWindow: () => HALF_AN_HOUR,
      stop
    }
  )

  stopper.watch()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(sessions.has('closable')).toBe(false)
  expect(sessions.has('held')).toBe(true)
  expect(stop).toHaveBeenCalledTimes(2)

  // Advancing further with unchanged lastActivityAt must not retry the unclosable session.
  await vi.advanceTimersByTimeAsync(10_000)
  expect(stop).toHaveBeenCalledTimes(2)
  stopper.dispose()
})

it('shortens a pending viewed-idle timer when the viewed chat becomes unviewed', async () => {
  vi.useFakeTimers()
  let now = NOW
  let isViewed = true
  const stop = vi.fn(async (id: string) => {
    sessions.delete(id)
  })
  const sessions = new Map<string, { child: { phase: string } | null }>([
    ['c0', { child: { phase: 'ready' } }]
  ])
  const stopper = new StructuredAgentSessionSpareAgentStop(
    {
      sessions: Object.assign(sessions, {
        lastActivityAt: () => NOW
      }),
      now: () => now,
      viewed: () => isViewed,
      hasOpenDispatch: () => false,
      childWorkOpen: () => false,
      isDisposed: () => false,
      logger: { warn: vi.fn(), error: vi.fn() }
    },
    {
      idleWindow: () => HALF_AN_HOUR,
      stop
    }
  )

  // Armed while viewed -> waits for VIEWED_IDLE_AGENT_MS.
  stopper.watch()
  isViewed = false
  now = NOW + SPARE_AGENT_IDLE_MS
  // Becoming unviewed shortens the pending timer instead of waiting the full 12.5 s.
  stopper.onUnviewed()
  await vi.advanceTimersByTimeAsync(1_000)
  expect(stop).toHaveBeenCalledTimes(1)
  expect(sessions.size).toBe(0)
  stopper.dispose()
})

it('does not churn timers or re-query hasOpenDispatch on repeated touches or push an earlier deadline backward', async () => {
  vi.useFakeTimers()
  const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout')
  const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout')
  const hasOpenDispatch = vi.fn(() => false)
  let now = NOW
  const stop = vi.fn(async (id: string) => {
    sessions.delete(id)
  })
  const sessions = new Map<string, { child: { phase: string } | null }>([
    ['viewed', { child: { phase: 'ready' } }]
  ])
  const lastActivity = new Map<string, number>([['viewed', NOW]])
  const stopper = new StructuredAgentSessionSpareAgentStop(
    {
      sessions: Object.assign(sessions, {
        lastActivityAt: (id: string) => lastActivity.get(id) ?? NOW
      }),
      now: () => now,
      viewed: (id) => id === 'viewed',
      hasOpenDispatch,
      childWorkOpen: () => false,
      isDisposed: () => false,
      logger: { warn: vi.fn(), error: vi.fn() }
    },
    {
      idleWindow: () => HALF_AN_HOUR,
      stop
    }
  )

  // Armed at t=0 for VIEWED_IDLE_AGENT_MS (deadline t=12_500).
  stopper.watch()
  expect(setTimeoutSpy).toHaveBeenCalledTimes(1)
  hasOpenDispatch.mockClear()

  // Repeated touches as time advances must not re-query hasOpenDispatch or clear/re-arm the timer.
  now = NOW + 2_000
  stopper.watch()
  now = NOW + 5_000
  stopper.watch()
  expect(hasOpenDispatch).not.toHaveBeenCalled()
  expect(clearTimeoutSpy).not.toHaveBeenCalled()
  expect(setTimeoutSpy).toHaveBeenCalledTimes(1)

  // At t=11_000 (1.5s left on 'viewed'), a fresh unviewed chat (due at t=14_000) must not push 'viewed' backward.
  now = NOW + VIEWED_IDLE_AGENT_MS - 1_500
  sessions.set('fresh-unviewed', { child: { phase: 'ready' } })
  lastActivity.set('fresh-unviewed', now)
  stopper.onUnviewed()
  expect(clearTimeoutSpy).not.toHaveBeenCalled()
  expect(setTimeoutSpy).toHaveBeenCalledTimes(1)

  // Advancing to the original t=12_500 deadline fires on schedule.
  now = NOW + VIEWED_IDLE_AGENT_MS
  await vi.advanceTimersByTimeAsync(VIEWED_IDLE_AGENT_MS)
  expect(stop).toHaveBeenCalledWith('viewed', expect.any(Function))
  stopper.dispose()
})

it('keeps an explicitly pre-warmed unsubscribed ready session warm past SPARE_AGENT_IDLE_MS and retires it on VIEWED_IDLE_AGENT_MS or after leaving', async () => {
  vi.useFakeTimers()
  let now = NOW
  const stop = vi.fn(async (id: string) => {
    sessions.delete(id)
  })
  const sessions = new Map<string, { child: { phase: string } | null }>([
    ['ready', { child: { phase: 'ready' } }],
    ['u0', { child: { phase: 'ready' } }],
    ['u1', { child: { phase: 'ready' } }],
    ['u2', { child: { phase: 'ready' } }]
  ])
  const lastActivity = new Map<string, number>([
    ['ready', NOW],
    ['u0', NOW + 3],
    ['u1', NOW + 2],
    ['u2', NOW + 1]
  ])
  const stopper = new StructuredAgentSessionSpareAgentStop(
    {
      sessions: Object.assign(sessions, {
        lastActivityAt: (id: string) => lastActivity.get(id) ?? NOW
      }),
      now: () => now,
      viewed: () => false,
      hasOpenDispatch: () => false,
      childWorkOpen: () => false,
      isDisposed: () => false,
      logger: { warn: vi.fn(), error: vi.fn() }
    },
    {
      idleWindow: () => HALF_AN_HOUR,
      stop
    }
  )

  expect(hasAnyLiveSpareAgentChild()).toBe(true)
  stopper.markPrewarmed('ready')
  stopper.watch()

  // Past SPARE_AGENT_IDLE_MS, all unviewed sessions retire while the pre-warmed ready session stays warm.
  now = NOW + SPARE_AGENT_IDLE_MS + 100
  await vi.advanceTimersByTimeAsync(SPARE_AGENT_IDLE_MS + 100)
  expect(sessions.has('ready')).toBe(true)
  expect(sessions.has('u0')).toBe(false)
  expect(sessions.has('u1')).toBe(false)
  expect(sessions.has('u2')).toBe(false)
  expect(hasAnyLiveSpareAgentChild()).toBe(true)

  // At VIEWED_IDLE_AGENT_MS, an unused pre-warmed session still retires so rest RAM stays lean.
  now = NOW + VIEWED_IDLE_AGENT_MS
  await vi.advanceTimersByTimeAsync(VIEWED_IDLE_AGENT_MS)
  expect(sessions.has('ready')).toBe(false)
  expect(hasAnyLiveSpareAgentChild()).toBe(false)

  // Once a pre-warmed session is later left via onUnviewed(id), its protection clears immediately.
  sessions.set('ready-2', { child: { phase: 'ready' } })
  lastActivity.set('ready-2', now)
  stopper.markPrewarmed('ready-2')
  now += SPARE_AGENT_IDLE_MS
  stopper.onUnviewed('ready-2')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(sessions.has('ready-2')).toBe(false)
  expect(hasAnyLiveSpareAgentChild()).toBe(false)
  stopper.dispose()
})
