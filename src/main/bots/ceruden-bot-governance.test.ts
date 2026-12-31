import { describe, expect, it, vi } from 'vitest'
import { startWithinLimit, watchBackgroundRun, type BackgroundRunPower } from './bot-background-run'
import { checkTidyUpDraft } from './bot-memory-tidy-up-draft'
import { resolveBotProjectRuntimeEnv } from './bot-project-runtime-env'
import type { BotRunSend, BotTurnEnd, BotTurnWatch } from './bot-run-turn-watch'
import {
  createCerudenBotGovernance,
  resolveBackgroundRunLimitMs,
  withBotTurnDeadlineEnv
} from './ceruden-bot-governance'

function fakePower(nowRef: { ms: number }): BackgroundRunPower {
  return {
    settled: () => true,
    checkFullWake: async () => true,
    suspends: () => 0,
    epoch: () => 1,
    awakeNow: () => nowRef.ms,
    wallNow: () => nowRef.ms,
    holdAwake: () => () => undefined
  }
}

function fakeTurnWatch(resolveWith: () => Promise<BotTurnEnd>): BotTurnWatch {
  return {
    next: () => resolveWith(),
    dispose: vi.fn()
  }
}

describe('CerudenBotGovernance', () => {
  it('enforces TurnSlotPool concurrency, DailySpendLedger soft budget caps, and child deadlock bypass', async () => {
    let nowMs = Date.UTC(2026, 11, 19, 10, 0, 0)
    const gov = createCerudenBotGovernance({
      maxConcurrent: 1,
      limits: { defaultBotDailyUsd: 5, globalDailyUsd: 10 },
      now: () => nowMs
    })

    const lease1 = await gov.acquireBackgroundSlot({ turnId: 'turn-1', botId: 'bot-a' })
    expect(gov.getSlotSnapshot().activeCount).toBe(1)

    // Second unrelated turn waits on slot while turn-1 holds it.
    const blocked = gov.tryAcquireBackgroundSlot({ turnId: 'turn-2', botId: 'bot-b' })
    expect(blocked).toEqual({ status: 'waiting', reason: 'slot' })

    // Blocking child bypasses slot gate so parent waiting on child cannot deadlock.
    const child = gov.tryAcquireBackgroundSlot({
      turnId: 'turn-1-child',
      botId: 'bot-a',
      parentTurnId: 'turn-1',
      parentBlockedOnChild: true
    })
    expect(child.status).toBe('admitted')
    if (child.status === 'admitted') {
      expect(child.bypassed).toBe(true)
      child.release()
    }
    lease1.release()

    // Record spend at bot daily cap -> new turn for bot-a is budget-gated.
    gov.recordSpend('bot-a', 5)
    expect(gov.getSpendSummary('bot-a').botUsd).toBe(5)
    expect(gov.tryAcquireBackgroundSlot({ turnId: 'turn-3', botId: 'bot-a' })).toEqual({
      status: 'waiting',
      reason: 'budget',
      budgetScope: 'bot'
    })

    // Next UTC day restores eligibility.
    nowMs += 24 * 60 * 60 * 1000
    const nextDay = gov.tryAcquireBackgroundSlot({ turnId: 'turn-4', botId: 'bot-a' })
    expect(nextDay.status).toBe('admitted')
    if (nextDay.status === 'admitted') {
      nextDay.release()
    }
  })

  it('tracks VisualCheckGate across dirty -> captured -> seenByModel on a later turn', () => {
    const gov = createCerudenBotGovernance()
    const gate = gov.getOrCreateVisualGate('sess-vis-1', 1)
    gate.markDirty('hero-card')
    expect(gov.checkVisualGateCanFinish('sess-vis-1').allowed).toBe(false)

    gate.recordCapture('hero-card', 1)
    // Same turn cannot mark seenByModel.
    expect(gate.recordSeen('hero-card', { turn: 1 })).toBe(false)
    expect(gov.checkVisualGateCanFinish('sess-vis-1').allowed).toBe(false)

    // Next turn delivery completes visual verification.
    gate.advanceTurn()
    expect(gate.flushCapturedAsSeen(2)).toEqual(['hero-card'])
    expect(gov.checkVisualGateCanFinish('sess-vis-1')).toEqual({ allowed: true })

    gov.clearSessionState('sess-vis-1')
  })

  it('gates bot-background-run startWithinLimit via TurnSlotPool, turnTimeoutMinutes, and evaluateQuietOutcome', async () => {
    const nowRef = { ms: 1000 }
    const gov = createCerudenBotGovernance({ maxConcurrent: 1 })
    const power = fakePower(nowRef)

    // Hold the single slot initially so the background run must wait for TurnSlotPool.
    const blocker = await gov.acquireBackgroundSlot({ turnId: 'blocker', botId: 'bot-other' })
    let startCalled = false
    let resolveTurn!: (end: BotTurnEnd) => void
    const turnPromise = new Promise<BotTurnEnd>((resolve) => {
      resolveTurn = resolve
    })

    const guard = gov.beginQuietGuard('sess-bg-1', {
      trigger: 'scheduled',
      requestedBy: null,
      parentRunId: null
    })
    guard.declareNothingToDo('No unread triage items.')

    const watch = watchBackgroundRun(power, 'sess-bg-1')
    const quietCallback = vi.fn()
    const runStart = startWithinLimit(
      watch,
      {
        setup: async () => fakeTurnWatch(() => turnPromise),
        start: async () => {
          startCalled = true
          return { messageId: 'm1' } as unknown as BotRunSend
        },
        stopTurn: async () => ({ outcome: 'accepted' })
      },
      600_000,
      {
        governance: gov,
        botId: 'bot-a',
        sessionId: 'sess-bg-1',
        turnTimeoutMinutes: 2,
        quietContext: { trigger: 'scheduled', requestedBy: null, parentRunId: null },
        onQuietEvaluated: quietCallback
      }
    )

    // Wait a microtask: run.start() must not fire until blocker releases its TurnSlotPool lease.
    await Promise.resolve()
    await Promise.resolve()
    expect(startCalled).toBe(false)
    expect(gov.getSlotSnapshot().queued).toHaveLength(1)

    blocker.release()
    await vi.waitFor(() => {
      expect(startCalled).toBe(true)
    })
    expect(gov.getSlotSnapshot().activeCount).toBe(1)

    resolveTurn({ outcome: 'success', message: 'All clear.' })
    const ended = await runStart.ended
    expect(ended).toEqual({ outcome: 'success', message: 'All clear.' })
    expect(gov.getSlotSnapshot().activeCount).toBe(0)
    expect(runStart.quietOutcome?.()).toMatchObject({
      suppressDelivery: true,
      decision: { outcome: 'nothing_to_do' }
    })
    expect(quietCallback).toHaveBeenCalledTimes(1)
    expect(resolveBackgroundRunLimitMs(600_000, 5)).toBe(300_000)

    watch.end()
    runStart.dispose()
  })

  it('injects sanitized CERUDEN_TURN_DEADLINE in bot-project-runtime-env via ceruden-bot-governance', async () => {
    const nowMs = Date.UTC(2026, 11, 19, 12, 0, 0)
    const env = withBotTurnDeadlineEnv(
      { EXISTING: '1', PERIENT_TURN_DEADLINE: 'stale' },
      { runOverrides: { timeoutMinutes: 10, tools: ['shell'] }, nowMs }
    )
    expect(env).toEqual({
      EXISTING: '1',
      CERUDEN_TURN_DEADLINE: '2026-12-19T12:10:00.000Z',
      PERIENT_TURN_DEADLINE: '2026-12-19T12:10:00.000Z'
    })

    const resolved = await resolveBotProjectRuntimeEnv({
      bot: { id: 'bot-env-1', skillProjects: [] },
      store: undefined,
      isOwnerTurn: false,
      turnTimeoutMinutes: 30,
      runOverrides: { timeoutMinutes: 12 },
      nowMs
    })
    // Narrowed to min(30, 12) = 12 minutes.
    expect(resolved.env.CERUDEN_TURN_DEADLINE).toBe('2026-12-19T12:12:00.000Z')
  })

  it('enforces shouldRunMemoryTidy threshold and corroboration filtering in checkTidyUpDraft', () => {
    const before = '# Memory\n- 2026-12-01 Existing verified fact.\n'
    const draft = {
      index:
        '# Memory\n- 2026-12-01 Existing verified fact.\n- 2026-12-19 Uncorroborated rumor alpha.\n- 2026-12-19 Corroborated build fix beta.\n',
      topics: new Map<string, string[]>(),
      replaced: []
    }

    const belowThreshold = checkTidyUpDraft(before, draft, {
      enforceTidyThreshold: true,
      tidyOptions: { softTargetBytes: 8192, hysteresis: 1.25 }
    })
    expect('refused' in belowThreshold).toBe(true)

    const checked = checkTidyUpDraft(before, draft, {
      enforceTidyThreshold: true,
      tidyOptions: { softTargetBytes: 10, hysteresis: 1 },
      statements: [
        { id: 's1', text: 'Uncorroborated rumor alpha.', origin: 'slack-channel-1' },
        { id: 's2', text: 'Corroborated build fix beta.', origin: 'github-pr-1' },
        { id: 's3', text: 'Corroborated build fix beta.', origin: 'ci-log-2' }
      ]
    })
    expect('plan' in checked).toBe(true)
    if ('plan' in checked) {
      const addedLines = checked.plan.change.added.map((entry) => entry.line)
      expect(addedLines.some((line) => line.includes('Corroborated build fix beta.'))).toBe(true)
      expect(addedLines.some((line) => line.includes('Uncorroborated rumor alpha.'))).toBe(false)
    }
  })
})
