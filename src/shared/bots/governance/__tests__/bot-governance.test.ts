import { describe, expect, it } from 'vitest'
import {
  BOT_BUDGET_TIERS_USD,
  BotRunPolicyError,
  computeBotBundleHash,
  corroborateMemoryStatements,
  createQuietOutcomeGuard,
  DailySpendLedger,
  estimateAbortedUsageUsd,
  evaluateBudgetGate,
  evaluateMemoryTidyThreshold,
  evaluateQuietOutcome,
  foldCorroboratedMemory,
  formatTurnDeadlineIso,
  isAllowedInferenceToolType,
  isStructuredOrLegacyQuiet,
  MAX_RUN_TIMEOUT_MINUTES,
  MAX_SPREAD_DAYS,
  mayDeclareNothingToDo,
  MEMORY_HARD_CAP_BYTES,
  MEMORY_SOFT_TARGET_BYTES,
  MEMORY_TIDY_HYSTERESIS,
  MEMORY_TIDY_TRIGGER_BYTES,
  MIN_CORROBORATION_SOURCES,
  narrowChildBudgetUsd,
  normalizeMemoryTokens,
  parseBotRunOverrides,
  LEGACY_TURN_DEADLINE_ENV,
  TURN_DEADLINE_ENV,
  QUIET_OUTCOME_MAX_REASON_CHARS,
  resolveBotDailyCapUsd,
  sanitizeBotRunOverrides,
  shouldRunMemoryTidy,
  shouldSkipWhenIdle,
  spreadOverDays,
  TurnSlotPool,
  UTC_DAY_MS,
  utcDayKey
} from '../index'

describe('bot governance — run-policy', () => {
  it('accepts allowlisted quality/speed overrides and rejects capability-widening keys', () => {
    const result = sanitizeBotRunOverrides(
      {
        model: 'gpt-fast',
        reasoning: 'medium',
        timeoutMinutes: 20,
        budgetUsd: 5,
        webSearch: false,
        tools: ['bash'],
        connectors: ['github'],
        asks: ['everyone'],
        memory: { write: true },
        permissionMode: 'bypass',
        unexpectedFlag: 1
      },
      {
        allowedModels: ['gpt-fast'],
        allowedReasoningByModel: { 'gpt-fast': ['low', 'medium'] },
        allowedBudgetTiersUsd: BOT_BUDGET_TIERS_USD,
        parentBudgetUsd: 25
      }
    )

    expect(result.ok).toBe(false)
    expect(result.overrides).toEqual({
      model: 'gpt-fast',
      reasoning: 'medium',
      timeoutMinutes: 20,
      budgetUsd: 5,
      webSearch: false
    })
    const byKey = new Map(result.rejected.map((entry) => [entry.key, entry.reason]))
    expect(byKey.get('tools')).toBe('capability_locked')
    expect(byKey.get('connectors')).toBe('capability_locked')
    expect(byKey.get('asks')).toBe('capability_locked')
    expect(byKey.get('memory')).toBe('capability_locked')
    expect(byKey.get('permissionMode')).toBe('capability_locked')
    expect(byKey.get('unexpectedFlag')).toBe('unknown_key')
  })

  it('blocks webSearch: true, unpinned models, incompatible reasoning, and invalid timeouts', () => {
    const result = sanitizeBotRunOverrides(
      { model: 'expensive-model', reasoning: 'xhigh', timeoutMinutes: 999, webSearch: true },
      {
        defaultModel: 'cheap-model',
        allowedModels: ['cheap-model'],
        allowedReasoningByModel: { 'cheap-model': ['low'] },
        maxTimeoutMinutes: 60
      }
    )
    expect(result.overrides).toEqual({})
    expect(result.rejected.map((entry) => entry.reason).sort()).toEqual([
      'invalid_value',
      'model_not_allowed',
      'reasoning_not_allowed',
      'widens_web_search'
    ])
  })

  it('enforces child budget narrowing and strict parsing errors', () => {
    const policy = { allowedBudgetTiersUsd: BOT_BUDGET_TIERS_USD, parentBudgetUsd: 25 }
    expect(sanitizeBotRunOverrides({ budgetUsd: 100 }, policy).rejected[0]?.reason).toBe(
      'exceeds_parent_budget'
    )
    expect(sanitizeBotRunOverrides({ budgetUsd: 5 }, policy)).toMatchObject({
      ok: true,
      overrides: { budgetUsd: 5 }
    })
    expect(sanitizeBotRunOverrides({ budgetUsd: 25 }, policy).ok).toBe(true)
    expect(
      sanitizeBotRunOverrides({ budgetUsd: 25 }, { ...policy, requireStrictChildNarrowing: true })
        .rejected[0]?.reason
    ).toBe('exceeds_parent_budget')

    expect(narrowChildBudgetUsd(25, 100)).toBe(25)
    expect(narrowChildBudgetUsd(25, 5)).toBe(5)
    expect(narrowChildBudgetUsd(25, undefined)).toBe(25)
    expect(narrowChildBudgetUsd(0, 5)).toBe(0)

    expect(() => parseBotRunOverrides({ webSearch: true })).toThrow(BotRunPolicyError)
    expect(() => parseBotRunOverrides(['not-an-object'])).toThrow(BotRunPolicyError)
    expect(parseBotRunOverrides(null)).toEqual({})
  })

  it('allowlists only function inference tool types', () => {
    expect(isAllowedInferenceToolType('function')).toBe(true)
    expect(isAllowedInferenceToolType('web_search_preview')).toBe(false)
    expect(isAllowedInferenceToolType('code_interpreter')).toBe(false)
    expect(isAllowedInferenceToolType('computer_use_preview')).toBe(false)
    expect(isAllowedInferenceToolType(null)).toBe(false)
  })

  it('formats CERUDEN_TURN_DEADLINE ISO-8601 UTC only for positive finite timeouts', () => {
    const now = Date.UTC(2026, 11, 18, 12, 0, 0)
    expect(TURN_DEADLINE_ENV).toBe('CERUDEN_TURN_DEADLINE')
    expect(LEGACY_TURN_DEADLINE_ENV).toBe('PERIENT_TURN_DEADLINE')
    expect(formatTurnDeadlineIso(15, now)).toBe('2026-12-18T12:15:00.000Z')
    expect(formatTurnDeadlineIso(undefined, now)).toBeUndefined()
    expect(formatTurnDeadlineIso(0, now)).toBeUndefined()
    expect(formatTurnDeadlineIso(-5, now)).toBeUndefined()
    expect(formatTurnDeadlineIso(Number.NaN, now)).toBeUndefined()
  })

  it('computes a deterministic, order-independent, boundary-safe SHA-256 bundle hash', async () => {
    const a = await computeBotBundleHash('soul text', [
      { name: 'z-skill', content: 'second' },
      { name: 'a-skill', content: 'first' }
    ])
    const b = await computeBotBundleHash('soul text', { 'a-skill': 'first', 'z-skill': 'second' })
    const c = await computeBotBundleHash('soul text!', { 'a-skill': 'first', 'z-skill': 'second' })
    const d = await computeBotBundleHash('soul ', [{ name: 'texta-skill', content: 'first' }])
    const e = await computeBotBundleHash('soul text', [{ name: 'a-skill', content: 'first' }])

    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(d).not.toBe(e)
  })

  it('rejects prototype keys, unmapped reasoning, non-finite caps, and out-of-range deadlines', () => {
    const policy = { allowedReasoningByModel: { 'gpt-4': ['low'] } }
    for (const protoKey of ['toString', 'constructor', '__proto__', 'valueOf', 'hasOwnProperty']) {
      const res = sanitizeBotRunOverrides({ model: protoKey, reasoning: 'low' }, policy)
      expect(res.ok).toBe(false)
      expect(res.rejected.map((r) => r.reason)).toContain('reasoning_not_allowed')
    }
    expect(sanitizeBotRunOverrides({ model: 'gpt-3.5', reasoning: 'low' }, policy).ok).toBe(false)
    expect(sanitizeBotRunOverrides({ reasoning: 'low' }, policy).ok).toBe(false)
    expect(
      sanitizeBotRunOverrides(
        { model: 'gpt-4', reasoning: 'low' },
        { allowedReasoningByModel: { 'gpt-4': 'low' as unknown as readonly string[] } }
      ).ok
    ).toBe(false)

    expect(sanitizeBotRunOverrides({ budgetUsd: 1 }, { maxBudgetUsd: Number.NaN }).ok).toBe(false)
    expect(sanitizeBotRunOverrides({ budgetUsd: 1 }, { maxBudgetUsd: -Infinity }).ok).toBe(false)
    expect(sanitizeBotRunOverrides({ budgetUsd: 1 }, { maxBudgetUsd: Infinity }).ok).toBe(false)
    expect(
      sanitizeBotRunOverrides(
        { budgetUsd: 1 },
        { parentBudgetUsd: Number.NaN, requireStrictChildNarrowing: true }
      ).ok
    ).toBe(false)
    expect(sanitizeBotRunOverrides({ budgetUsd: 1 }, { parentBudgetUsd: Infinity }).ok).toBe(false)

    expect(
      sanitizeBotRunOverrides({ timeoutMinutes: 1 }, { maxTimeoutMinutes: Number.NaN }).ok
    ).toBe(false)
    expect(sanitizeBotRunOverrides({ timeoutMinutes: 1 }, { maxTimeoutMinutes: Infinity }).ok).toBe(
      false
    )
    expect(
      sanitizeBotRunOverrides(
        { timeoutMinutes: MAX_RUN_TIMEOUT_MINUTES },
        { maxTimeoutMinutes: MAX_RUN_TIMEOUT_MINUTES + 100 }
      ).ok
    ).toBe(true)
    expect(
      sanitizeBotRunOverrides(
        { timeoutMinutes: MAX_RUN_TIMEOUT_MINUTES + 1 },
        { maxTimeoutMinutes: MAX_RUN_TIMEOUT_MINUTES + 100 }
      ).ok
    ).toBe(false)
    expect(sanitizeBotRunOverrides({ timeoutMinutes: 1e20 }, {}).ok).toBe(false)

    expect(formatTurnDeadlineIso(1e12, 0)).toBeUndefined()
    expect(formatTurnDeadlineIso(Number.MAX_VALUE, 0)).toBeUndefined()
    expect(formatTurnDeadlineIso(Infinity, 0)).toBeUndefined()
    expect(formatTurnDeadlineIso(1, Number.NaN)).toBeUndefined()
    expect(formatTurnDeadlineIso(1, 8.64e15 - 1000)).toBeUndefined()
    expect(formatTurnDeadlineIso(1, 8.64e15 - 60_000)).toBe('+275760-09-13T00:00:00.000Z')
  })
})

describe('bot governance — budget-queue', () => {
  it('splits spend proportionally across UTC midnight boundaries and handles empty spans', () => {
    const start = Date.UTC(2026, 5, 1, 21, 0, 0)
    const end = Date.UTC(2026, 5, 2, 3, 0, 0)
    const slices = spreadOverDays(12, start, end)
    expect(slices).toEqual([
      { day: '2026-06-01', usd: 6 },
      { day: '2026-06-02', usd: 6 }
    ])
    expect(spreadOverDays(5, start, start)).toEqual([{ day: utcDayKey(start), usd: 5 }])
    expect(spreadOverDays(-10, start, end)).toEqual([
      { day: '2026-06-01', usd: 0 },
      { day: '2026-06-02', usd: 0 }
    ])
  })

  it('estimates aborted usage conservatively from byte lengths', () => {
    const usd = estimateAbortedUsageUsd({
      requestBytes: 4001,
      inputUsdPerMillion: 10,
      responseBytes: 400,
      outputUsdPerMillion: 30
    })
    // ceil(4001/4)=1001 input tokens * 10/1e6 + 100 output tokens * 30/1e6
    expect(usd).toBeCloseTo(0.01001 + 0.003, 10)
  })

  it('soft-gates new turns with explicit budget vs slot wait reasons without starving other bots', async () => {
    let now = Date.UTC(2026, 5, 1, 10, 0, 0)
    const ledger = new DailySpendLedger()
    ledger.record('bot-a', 10, now)

    expect(
      evaluateBudgetGate(
        { globalDailyUsd: 50, defaultBotDailyUsd: 10 },
        { globalUsd: 10, botUsd: 10 },
        'bot-a',
        '2026-06-01'
      )
    ).toMatchObject({ allowed: false, reason: 'budget', scope: 'bot' })

    const pool = new TurnSlotPool({
      maxConcurrent: 1,
      limits: { globalDailyUsd: 50, defaultBotDailyUsd: 20, perBotDailyUsd: { 'bot-a': 10 } },
      ledger,
      now: () => now
    })

    const heldBudget = pool.acquire({ turnId: 't-a', botId: 'bot-a' })
    expect(pool.status().queued).toEqual([{ turnId: 't-a', botId: 'bot-a', reason: 'budget' }])

    // bot-b is still under budget, so bot-a being capped must not block bot-b.
    const leaseB = pool.tryAcquire({ turnId: 't-b', botId: 'bot-b' })
    expect(leaseB.status).toBe('admitted')
    if (leaseB.status !== 'admitted') {
      return
    }

    const heldSlot = pool.acquire({ turnId: 't-c', botId: 'bot-c' })
    expect(pool.status().queued).toEqual([
      { turnId: 't-a', botId: 'bot-a', reason: 'budget' },
      { turnId: 't-c', botId: 'bot-c', reason: 'slot' }
    ])

    // Releasing t-b admits t-c (slot) while t-a stays queued for budget.
    leaseB.release()
    leaseB.release() // idempotent
    const leaseC = await heldSlot
    expect(leaseC.turnId).toBe('t-c')
    expect(pool.status().queued).toEqual([{ turnId: 't-a', botId: 'bot-a', reason: 'budget' }])

    // Rolling to the next UTC day transitions t-a from budget wait to slot wait, then admits on release.
    now = Date.UTC(2026, 5, 2, 0, 0, 1)
    pool.drain()
    expect(pool.status().queued).toEqual([{ turnId: 't-a', botId: 'bot-a', reason: 'slot' }])

    leaseC.release()
    const leaseA = await heldBudget
    expect(leaseA.turnId).toBe('t-a')
    leaseA.release()
  })

  it('bypasses queue and soft cap for blocking children of active parents only', () => {
    const now = Date.UTC(2026, 5, 1, 10, 0, 0)
    const ledger = new DailySpendLedger()
    const pool = new TurnSlotPool({
      maxConcurrent: 1,
      limits: { globalDailyUsd: 5 },
      ledger,
      now: () => now
    })

    const parent = pool.tryAcquire({ turnId: 'parent-1', botId: 'bot-p' })
    expect(parent.status).toBe('admitted')
    if (parent.status !== 'admitted') {
      return
    }
    // Even after the global daily cap is exceeded mid-turn, the blocking child must not deadlock.
    ledger.record('bot-p', 6, now)

    const child = pool.tryAcquire({
      turnId: 'child-1',
      botId: 'bot-c',
      parentTurnId: 'parent-1',
      parentBlockedOnChild: true
    })
    expect(child).toMatchObject({ status: 'admitted', bypassed: true })
    expect(pool.status().activeCount).toBe(2)

    // Non-blocking child or child naming an unknown parent still waits.
    expect(
      pool.tryAcquire({
        turnId: 'async-child',
        botId: 'bot-c',
        parentTurnId: 'parent-1',
        parentBlockedOnChild: false
      })
    ).toEqual({ status: 'waiting', reason: 'budget', budgetScope: 'global' })
    expect(
      pool.tryAcquire({
        turnId: 'orphan-child',
        botId: 'bot-c',
        parentTurnId: 'missing',
        parentBlockedOnChild: true
      })
    ).toEqual({ status: 'waiting', reason: 'budget', budgetScope: 'global' })

    if (child.status === 'admitted') {
      child.release()
    }
    parent.release()
  })

  it('rejects duplicate turnIds and supports AbortSignal cancellation', async () => {
    const pool = new TurnSlotPool({ maxConcurrent: 1 })
    const first = pool.tryAcquire({ turnId: 't1', botId: 'b1' })
    expect(() => pool.tryAcquire({ turnId: 't1', botId: 'b1' })).toThrow(/already active or queued/)

    const controller = new AbortController()
    const waiting = pool.acquire({ turnId: 't2', botId: 'b1' }, controller.signal)
    controller.abort()
    await expect(waiting).rejects.toThrow(/aborted/)
    expect(pool.status().queued).toHaveLength(0)

    if (first.status === 'admitted') {
      first.release()
    }
  })

  it('fails closed on non-finite caps/spend and bounds day splitting and ledger precision', () => {
    expect(
      resolveBotDailyCapUsd({ defaultBotDailyUsd: 5, perBotDailyUsd: { a: Number.NaN } }, 'a')
    ).toBe(0)
    expect(
      resolveBotDailyCapUsd({ defaultBotDailyUsd: 5, perBotDailyUsd: { a: -Infinity } }, 'a')
    ).toBe(0)
    expect(
      resolveBotDailyCapUsd({ defaultBotDailyUsd: 5, perBotDailyUsd: { a: Infinity } }, 'a')
    ).toBe(0)
    expect(resolveBotDailyCapUsd({ defaultBotDailyUsd: 5, perBotDailyUsd: { a: -1 } }, 'a')).toBe(0)
    expect(resolveBotDailyCapUsd({ defaultBotDailyUsd: 5, perBotDailyUsd: {} }, 'toString')).toBe(5)
    expect(resolveBotDailyCapUsd({ defaultBotDailyUsd: null }, 'a')).toBeNull()

    expect(
      evaluateBudgetGate(
        { globalDailyUsd: Number.NaN },
        { globalUsd: 0, botUsd: 0 },
        'a',
        '2026-06-01'
      )
    ).toMatchObject({ allowed: false, scope: 'global', limitUsd: 0 })
    expect(
      evaluateBudgetGate(
        { globalDailyUsd: 10 },
        { globalUsd: Number.NaN, botUsd: 0 },
        'a',
        '2026-06-01'
      )
    ).toMatchObject({ allowed: false, scope: 'global' })
    expect(
      evaluateBudgetGate(
        { defaultBotDailyUsd: 10 },
        { globalUsd: 0, botUsd: Number.NaN },
        'a',
        '2026-06-01'
      )
    ).toMatchObject({ allowed: false, scope: 'bot' })

    expect(utcDayKey(Date.UTC(10000, 0, 15))).toBe('10000-01-15')
    expect(utcDayKey(Date.UTC(-5, 0, 1))).toBe('-0005-01-01')
    expect(() => utcDayKey(Number.NaN)).toThrow(RangeError)
    expect(() => utcDayKey(Infinity)).toThrow(RangeError)
    expect(() => utcDayKey(8.64e15 + 1)).toThrow(RangeError)

    expect(spreadOverDays(1, 0, Infinity)).toEqual([])
    expect(spreadOverDays(1, Number.NaN, 100)).toEqual([])
    expect(spreadOverDays(1, -Infinity, 100)).toEqual([])
    expect(spreadOverDays(1, 0, 8.64e15)).toHaveLength(MAX_SPREAD_DAYS)
    expect(spreadOverDays(1, 0, (MAX_SPREAD_DAYS + 200) * UTC_DAY_MS)).toHaveLength(MAX_SPREAD_DAYS)

    const yearStart = Date.UTC(2026, 0, 1)
    const yearSlices = spreadOverDays(7, yearStart, yearStart + 365 * UTC_DAY_MS)
    expect(yearSlices.reduce((sum, s) => sum + s.usd, 0)).toBe(7)
    expect(spreadOverDays(1e305, yearStart, yearStart + 2 * UTC_DAY_MS)).toEqual([
      { day: '2026-01-01', usd: 5e304 },
      { day: '2026-01-02', usd: 5e304 }
    ])

    const ledger = new DailySpendLedger()
    for (let i = 0; i < 10; i += 1) {
      ledger.record('bot-a', 0.1, yearStart)
    }
    expect(ledger.spentForBot('bot-a', '2026-01-01')).toBe(1)
    expect(ledger.spentGlobal('2026-01-01')).toBe(1)
    ledger.recordSpan('bot-b', 0, Number.NaN, 100)
    ledger.record('bot-b', 1, Number.NaN)
    expect(ledger.spentForBot('bot-b', '2026-01-01')).toBe(0)
    ledger.recordSpan('bot-c', 1, yearStart, yearStart + 3 * UTC_DAY_MS)
    expect(
      ledger.spentForBot('bot-c', '2026-01-01') +
        ledger.spentForBot('bot-c', '2026-01-02') +
        ledger.spentForBot('bot-c', '2026-01-03')
    ).toBeCloseTo(1, 6)

    expect(
      estimateAbortedUsageUsd({ requestBytes: 1e10, bytesPerToken: 1e-308, inputUsdPerMillion: 0 })
    ).toBe(0)
    expect(
      Number.isFinite(
        estimateAbortedUsageUsd({ requestBytes: Number.MAX_VALUE, inputUsdPerMillion: 100 })
      )
    ).toBe(true)
    expect(
      estimateAbortedUsageUsd({
        requestBytes: Number.MAX_VALUE,
        bytesPerToken: 1e-6,
        inputUsdPerMillion: 1e10
      })
    ).toBe(0)
  })

  it('rejects aborted signals and duplicate turnIds asynchronously and does not double-count blocked parents', async () => {
    const pool = new TurnSlotPool({ maxConcurrent: 2 })
    const aborted = new AbortController()
    aborted.abort()
    await expect(
      pool.acquire({ turnId: 't-aborted', botId: 'b1' }, aborted.signal)
    ).rejects.toThrow(/aborted/)
    expect(pool.status().activeCount).toBe(0)

    const p1 = await pool.acquire({ turnId: 'p1', botId: 'b1' })
    const dupPromise = pool.acquire({ turnId: 'p1', botId: 'b1' })
    await expect(dupPromise).rejects.toThrow(/already active or queued/)

    const c1 = await pool.acquire({
      turnId: 'c1',
      botId: 'b1',
      parentTurnId: 'p1',
      parentBlockedOnChild: true
    })
    expect(pool.status().activeCount).toBe(2)

    const t2 = pool.tryAcquire({ turnId: 't2', botId: 'b2' })
    expect(t2.status).toBe('admitted')
    expect(pool.tryAcquire({ turnId: 't3', botId: 'b3' })).toEqual({
      status: 'waiting',
      reason: 'slot'
    })

    // Releasing parent first promotes c1 to hold its own slot until c1 finishes.
    p1.release()
    expect(pool.tryAcquire({ turnId: 't3', botId: 'b3' })).toEqual({
      status: 'waiting',
      reason: 'slot'
    })
    c1.release()
    if (t2.status === 'admitted') {
      t2.release()
    }
    expect(pool.status().activeCount).toBe(0)
  })
})

describe('bot governance — memory-corroboration', () => {
  it('normalizes Unicode and code identifiers without naive English -s stripping', () => {
    expect(normalizeMemoryTokens('status class redis https')).toEqual([
      'status',
      'class',
      'redis',
      'https'
    ])
    expect(normalizeMemoryTokens('maxRetries and max_retries')).toEqual([
      'max',
      'retries',
      'and',
      'max',
      'retries'
    ])
    expect(normalizeMemoryTokens('CAFÉ')).toEqual(normalizeMemoryTokens('café'))
    expect(normalizeMemoryTokens('Сервер отвечает')).toEqual(['сервер', 'отвечает'])
    expect(normalizeMemoryTokens('設定を確認').length).toBeGreaterThanOrEqual(2)
  })

  it('requires >= 2 distinct origins for unverified facts while promoting trusted human feedback and partially folding siblings', () => {
    expect(MIN_CORROBORATION_SOURCES).toBe(2)
    const batch = corroborateMemoryStatements([
      { id: 'h1', text: 'Owner prefers terse release notes.', origin: 'owner', trusted: true },
      { id: 'a1', text: 'Deploy pipeline runs pnpm check before release.', origin: 'github:pr-10' },
      { id: 'a2', text: 'Deploy pipeline runs pnpm check before release', origin: 'slack:u-2' },
      { id: 'b1', text: 'Staging database resets every Sunday night.', origin: 'slack:u-1' },
      { id: 'b2', text: 'Staging database resets every Sunday night.', origin: 'slack:u-1' },
      {
        id: 'c1',
        text: 'Completely unrelated claim about billing.',
        origin: 'slack:u-9',
        groupKey: 'g'
      },
      {
        id: 'c2',
        text: 'Rotate webhook signing secret monthly.',
        origin: 'github:u-8',
        groupKey: 'g'
      },
      { id: 'e1', text: '   ', origin: 'slack:u-3' },
      { id: 'u1', text: 'Anonymous token claim here', origin: '  ' },
      { id: 'u2', text: 'Anonymous token claim here', origin: 'slack:u-4' }
    ])

    expect(batch.promoted.map((entry) => entry.id)).toEqual(['h1', 'a1', 'a2'])
    expect(batch.promoted[0]?.reason).toBe('trusted_human')
    expect(batch.promoted[1]?.origins).toEqual(['github:pr-10', 'slack:u-2'])

    const pendingById = new Map(batch.pending.map((entry) => [entry.id, entry]))
    expect(pendingById.get('b1')?.reason).toBe('insufficient_sources')
    expect(pendingById.get('b2')?.missingSources).toBe(1)
    expect(pendingById.get('c1')?.reason).toBe('insufficient_sources')
    expect(pendingById.get('c2')?.reason).toBe('insufficient_sources')
    expect(pendingById.get('e1')?.reason).toBe('empty_content')
    expect(pendingById.get('u1')?.missingSources).toBe(1)

    // Subsequent fold promotes b1/b2 once a second distinct origin arrives, leaving c1 pending.
    const folded = foldCorroboratedMemory(
      [pendingById.get('b1')!.input, pendingById.get('c1')!.input],
      [{ id: 'b3', text: 'Staging database resets every Sunday night.', origin: 'linear:issue-9' }]
    )
    expect(folded.promoted.map((entry) => entry.id).sort()).toEqual(['b1', 'b3'])
    expect(folded.remainingPending.map((entry) => entry.id)).toEqual(['c1'])
  })

  it('applies 8 KiB soft target, 16 KiB hard cap, and 1.25x hysteresis (10 KiB trigger)', () => {
    expect(MEMORY_SOFT_TARGET_BYTES).toBe(8192)
    expect(MEMORY_HARD_CAP_BYTES).toBe(16384)
    expect(MEMORY_TIDY_HYSTERESIS).toBe(1.25)
    expect(MEMORY_TIDY_TRIGGER_BYTES).toBe(10240)

    expect(shouldRunMemoryTidy(8192)).toBe(false)
    expect(shouldRunMemoryTidy(10239)).toBe(false)
    expect(shouldRunMemoryTidy(10240)).toBe(true)
    expect(shouldRunMemoryTidy(16384)).toBe(true)
    expect(shouldRunMemoryTidy(100, { force: true })).toBe(true)
    expect(evaluateMemoryTidyThreshold(10240).reason).toBe('hysteresis_exceeded')
    expect(evaluateMemoryTidyThreshold(16384).reason).toBe('hard_cap')
    expect(
      evaluateMemoryTidyThreshold(15000, { softTargetBytes: 14000, hardCapBytes: 15000 })
        .triggerBytes
    ).toBe(15000)
  })

  it('strips invisible origin chars and clamps/defaults non-finite corroboration and tidy thresholds', () => {
    const sybil = corroborateMemoryStatements([
      { id: '1', text: 'Always run tests first', origin: 'github:user1' },
      { id: '2', text: 'Always run tests first', origin: 'github:user1\u200b' },
      { id: '3', text: 'Always run tests first', origin: 'github:user1\u00ad' }
    ])
    expect(sybil.promoted).toEqual([])
    expect(sybil.pending).toHaveLength(3)

    const nanSources = corroborateMemoryStatements(
      [{ id: '1', text: 'foo bar baz', origin: 'o1' }],
      { minSources: Number.NaN }
    )
    expect(nanSources.pending[0]?.missingSources).toBe(MIN_CORROBORATION_SOURCES - 1)

    const zeroOverlap = corroborateMemoryStatements(
      [
        { id: '1', text: 'cats sleep quietly', origin: 'o1' },
        { id: '2', text: '   ', origin: 'o2' },
        { id: '3', text: 'rockets launch upward', origin: 'o3' }
      ],
      { minOverlap: 0 }
    )
    expect(zeroOverlap.promoted).toEqual([])

    expect(evaluateMemoryTidyThreshold(Infinity)).toMatchObject({
      shouldRun: true,
      reason: 'hard_cap'
    })
    expect(
      evaluateMemoryTidyThreshold(MEMORY_TIDY_TRIGGER_BYTES, {
        softTargetBytes: Number.NaN,
        hardCapBytes: Number.NaN,
        hysteresis: Number.NaN
      })
    ).toMatchObject({
      shouldRun: true,
      reason: 'hysteresis_exceeded',
      softTargetBytes: MEMORY_SOFT_TARGET_BYTES,
      hardCapBytes: MEMORY_HARD_CAP_BYTES
    })
  })
})

describe('bot governance — quiet-outcome', () => {
  const scheduled = { trigger: 'scheduled', requestedBy: null, parentRunId: null } as const

  it('permits nothing_to_do only on unprompted scheduled runs', () => {
    expect(mayDeclareNothingToDo(scheduled)).toBe(true)
    expect(
      mayDeclareNothingToDo({ trigger: 'scheduled', requestedBy: 'u1', parentRunId: null })
    ).toBe(false)
    expect(
      mayDeclareNothingToDo({ trigger: 'scheduled', requestedBy: null, parentRunId: 'p1' })
    ).toBe(false)
    expect(mayDeclareNothingToDo({ trigger: 'manual', requestedBy: null, parentRunId: null })).toBe(
      false
    )
    expect(
      mayDeclareNothingToDo({ trigger: 'mention', requestedBy: null, parentRunId: null })
    ).toBe(false)
    expect(mayDeclareNothingToDo({ trigger: 'retry', requestedBy: null, parentRunId: null })).toBe(
      false
    )
    expect(mayDeclareNothingToDo({ trigger: 'child', requestedBy: null, parentRunId: null })).toBe(
      false
    )
  })

  it('enforces mutual exclusion between nothing_to_do and side effects, plus withdraw and seal', () => {
    const guard = createQuietOutcomeGuard(scheduled)
    expect(guard.declareNothingToDo('   ')).toEqual({ ok: false, reason: 'empty_reason' })

    const longReason = `No   changes\n${'x'.repeat(400)}`
    const declared = guard.declareNothingToDo(longReason, '2026-12-18T12:00:00.000Z')
    expect(declared.ok).toBe(true)
    if (declared.ok) {
      expect(declared.declaration.reason.length).toBe(QUIET_OUTCOME_MAX_REASON_CHARS)
      expect(declared.declaration.reason.startsWith('No changes ')).toBe(true)
    }

    expect(guard.recordSideEffect()).toEqual({ allowed: false, reason: 'already_declared' })
    expect(guard.withdrawDeclaration()).toEqual({ ok: true })
    expect(guard.recordSideEffect()).toEqual({ allowed: true })
    expect(guard.declareNothingToDo('never mind')).toEqual({ ok: false, reason: 'already_acted' })

    expect(guard.seal()).toEqual({
      outcome: 'reply',
      reason: 'side_effect_recorded',
      suppressDelivery: false
    })
    expect(guard.recordSideEffect()).toEqual({ allowed: false, reason: 'sealed' })
    expect(guard.withdrawDeclaration()).toEqual({ ok: false, reason: 'sealed' })

    const quietGuard = createQuietOutcomeGuard(scheduled)
    quietGuard.declareNothingToDo('All checks green', '2026-12-18T12:00:00.000Z')
    expect(quietGuard.seal()).toEqual({
      outcome: 'nothing_to_do',
      declaration: {
        kind: 'nothing_to_do',
        reason: 'All checks green',
        declaredAt: '2026-12-18T12:00:00.000Z'
      },
      suppressDelivery: true
    })
  })

  it('evaluates stateless outcomes, legacy NO_REPLY fallback, and skipWhenIdle', () => {
    expect(
      evaluateQuietOutcome({ context: scheduled, declared: null, sideEffectCount: 0 })
    ).toEqual({ outcome: 'reply', reason: 'not_declared', suppressDelivery: false })

    expect(
      isStructuredOrLegacyQuiet({
        context: scheduled,
        declared: null,
        sideEffectCount: 0,
        replyText: 'NO_REPLY'
      })
    ).toBe(true)
    expect(
      isStructuredOrLegacyQuiet({
        context: scheduled,
        declared: null,
        sideEffectCount: 1,
        replyText: 'NO_REPLY'
      })
    ).toBe(false)

    expect(shouldSkipWhenIdle({ isScheduled: true, skipWhenIdle: true, hasNewWork: false })).toBe(
      true
    )
    expect(shouldSkipWhenIdle({ isScheduled: true, skipWhenIdle: true, hasNewWork: true })).toBe(
      false
    )
    expect(
      shouldSkipWhenIdle({
        isScheduled: true,
        skipWhenIdle: true,
        hasNewWork: false,
        hasPendingFollowUp: true
      })
    ).toBe(false)
    expect(
      shouldSkipWhenIdle({ isScheduled: true, skipWhenIdle: true, hasNewWork: false, forced: true })
    ).toBe(false)
    expect(shouldSkipWhenIdle({ isScheduled: false, skipWhenIdle: true, hasNewWork: false })).toBe(
      false
    )
  })

  it('slices surrogate pairs safely, rejects empty reasons or invalid sideEffectCount, and clones state', () => {
    const context: { trigger: 'scheduled' | 'manual'; requestedBy: null; parentRunId: null } = {
      trigger: 'scheduled',
      requestedBy: null,
      parentRunId: null
    }
    const guard = createQuietOutcomeGuard(context)
    context.trigger = 'manual'
    const emoji = guard.declareNothingToDo(`${'a'.repeat(299)}😀`, '2026-12-18T12:00:00.000Z')
    expect(emoji.ok).toBe(true)
    if (emoji.ok) {
      expect(emoji.declaration.reason).toHaveLength(299)
      expect(emoji.declaration.reason.isWellFormed()).toBe(true)
      emoji.declaration.reason = ''
    }
    const snapshot = guard.currentDeclaration
    expect(snapshot?.reason).toHaveLength(299)
    if (snapshot) {
      snapshot.reason = ''
    }
    expect(guard.seal()).toMatchObject({ outcome: 'nothing_to_do', suppressDelivery: true })

    const spaceGuard = createQuietOutcomeGuard(scheduled)
    const spaced = spaceGuard.declareNothingToDo(`${'a'.repeat(299)} bbb`)
    expect(spaced.ok && spaced.declaration.reason).toBe('a'.repeat(299))

    const blank = { kind: 'nothing_to_do' as const, reason: ' \n\t ', declaredAt: '2026-01-01' }
    expect(
      evaluateQuietOutcome({ context: scheduled, declared: blank, sideEffectCount: 0 })
    ).toEqual({ outcome: 'reply', reason: 'not_declared', suppressDelivery: false })
    const valid = { kind: 'nothing_to_do' as const, reason: 'idle', declaredAt: '2026-01-01' }
    for (const badCount of [Number.NaN, -1, 0.5, Infinity]) {
      expect(
        evaluateQuietOutcome({ context: scheduled, declared: valid, sideEffectCount: badCount })
      ).toEqual({ outcome: 'reply', reason: 'side_effect_recorded', suppressDelivery: false })
      expect(
        isStructuredOrLegacyQuiet({
          context: scheduled,
          declared: valid,
          sideEffectCount: badCount,
          replyText: 'NO_REPLY'
        })
      ).toBe(false)
    }
  })

  it('blocks nothing_to_do and legacy NO_REPLY after even failed attempted edits (defaulting counts to 0)', () => {
    const valid = { kind: 'nothing_to_do' as const, reason: 'idle', declaredAt: '2026-01-01' }
    expect(
      evaluateQuietOutcome({ context: scheduled, declared: valid, sideEffectCount: 0 })
    ).toMatchObject({ outcome: 'nothing_to_do', suppressDelivery: true })

    for (const extra of [
      { attemptedEditCount: 1 },
      { failedEditCount: 1 },
      { attemptedEditCount: 2, failedEditCount: 1 },
      { attemptedEditCount: Number.NaN },
      { failedEditCount: -1 },
      { attemptedEditCount: 0.5 },
      { failedEditCount: Infinity }
    ]) {
      expect(
        evaluateQuietOutcome({ context: scheduled, declared: valid, sideEffectCount: 0, ...extra })
      ).toEqual({ outcome: 'reply', reason: 'edit_attempted', suppressDelivery: false })
      expect(
        isStructuredOrLegacyQuiet({
          context: scheduled,
          declared: null,
          sideEffectCount: 0,
          replyText: 'NO_REPLY',
          ...extra
        })
      ).toBe(false)
    }

    const guard = createQuietOutcomeGuard(scheduled)
    expect(guard.recordFailedEdit()).toEqual({ allowed: true })
    expect(guard.acted).toBe(true)
    expect(guard.attemptedEdits).toBe(1)
    expect(guard.failedEdits).toBe(1)
    expect(guard.declareNothingToDo('edit failed anyway')).toEqual({
      ok: false,
      reason: 'already_acted'
    })
    expect(guard.seal()).toEqual({
      outcome: 'reply',
      reason: 'edit_attempted',
      suppressDelivery: false
    })
    expect(guard.recordAttemptedEdit()).toEqual({ allowed: false, reason: 'sealed' })

    const declaredGuard = createQuietOutcomeGuard(scheduled)
    expect(declaredGuard.declareNothingToDo('clean')).toMatchObject({ ok: true })
    expect(declaredGuard.recordAttemptedEdit()).toEqual({
      allowed: false,
      reason: 'already_declared'
    })
  })
})
