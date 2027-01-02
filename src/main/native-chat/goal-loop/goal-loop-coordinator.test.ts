import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseGoalLoopCommand } from '../../../shared/native-chat/goal-loop-types'
import {
  GoalLoopCoordinator,
  type GoalLoopHostAdapter,
  type GoalLoopTurnCompletion,
  type GoalLoopVerifyOutcome
} from './goal-loop-coordinator'
import {
  GOAL_LOOP_COMPLETE_MARKER,
  isGoalCriteriaConfirmed,
  truncateGoalVerifyOutput
} from './goal-loop-policy'

function createTestHost(
  assistantReplies: Map<string, string>,
  runVerifyCommand?: (sessionId: string, command: string) => Promise<GoalLoopVerifyOutcome>
) {
  let completionEmitter:
    | ((event: {
        type: 'completion' | 'prompt' | 'end'
        completion?: GoalLoopTurnCompletion
      }) => void)
    | null = null
  let closedHandler: ((sessionId: string) => void) | null = null
  const sentPrompts: { sessionId: string; text: string }[] = []
  const unsubscribed = vi.fn()

  const adapter: GoalLoopHostAdapter = {
    subscribeTurnCompletions: (subscriber) => {
      completionEmitter = subscriber.emit
      closedHandler = subscriber.onClosed ?? null
      return unsubscribed
    },
    sendFollowUp: async (sessionId, text) => {
      sentPrompts.push({ sessionId, text })
      return true
    },
    readLastAssistantText: async (sessionId) => assistantReplies.get(sessionId) ?? null,
    ...(runVerifyCommand ? { runVerifyCommand } : {})
  }

  return {
    adapter,
    sentPrompts,
    unsubscribed,
    emitCompletion: (completion: GoalLoopTurnCompletion) => {
      completionEmitter?.({ type: 'completion', completion })
    },
    emitClosed: (sessionId: string) => {
      closedHandler?.(sessionId)
    }
  }
}

describe('GoalLoopCoordinator invariants', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('parses /goal and /goal --verify command variants and rejects negated completion claims', () => {
    expect(parseGoalLoopCommand('/goal fix failing tests')).toEqual({
      kind: 'start',
      criteria: 'fix failing tests'
    })
    expect(parseGoalLoopCommand('/goal --verify "pnpm test" fix all tests')).toEqual({
      kind: 'start',
      criteria: 'fix all tests',
      verifyCommand: 'pnpm test'
    })
    expect(parseGoalLoopCommand("/goal --verify 'npm run lint && npm test' green CI")).toEqual({
      kind: 'start',
      criteria: 'green CI',
      verifyCommand: 'npm run lint && npm test'
    })
    expect(parseGoalLoopCommand('/goal --verify="pnpm tc:node" zero type errors')).toEqual({
      kind: 'start',
      criteria: 'zero type errors',
      verifyCommand: 'pnpm tc:node'
    })
    expect(parseGoalLoopCommand('/goal --verify=pytest fix parser')).toEqual({
      kind: 'start',
      criteria: 'fix parser',
      verifyCommand: 'pytest'
    })
    expect(parseGoalLoopCommand('/goal --verify "pnpm test"')).toEqual({
      kind: 'start',
      criteria: 'Verification passes: pnpm test',
      verifyCommand: 'pnpm test'
    })
    expect(parseGoalLoopCommand('/goal --verify ""')).toEqual({ kind: 'empty' })
    expect(parseGoalLoopCommand('/goal --verify "unclosed quote')).toEqual({ kind: 'empty' })
    expect(parseGoalLoopCommand('/goal pause')).toEqual({ kind: 'pause' })
    expect(parseGoalLoopCommand('/goal resume')).toEqual({ kind: 'resume' })
    expect(parseGoalLoopCommand('/goal clear')).toEqual({ kind: 'clear' })
    expect(parseGoalLoopCommand('/goal')).toEqual({ kind: 'empty' })
    expect(parseGoalLoopCommand('/other something')).toBeNull()

    expect(isGoalCriteriaConfirmed(`All checks pass. ${GOAL_LOOP_COMPLETE_MARKER}`)).toBe(true)
    expect(isGoalCriteriaConfirmed('All goal criteria are met and verified.')).toBe(true)
    expect(isGoalCriteriaConfirmed('The goal criteria are not yet met; 2 tests still fail.')).toBe(
      false
    )
    expect(isGoalCriteriaConfirmed(`Not ready for ${GOAL_LOOP_COMPLETE_MARKER} yet.`)).toBe(false)
  })

  it('strictly blocks completion when verifyCommand fails and feeds bounded failure output into next pass', async () => {
    vi.useFakeTimers()
    const replies = new Map<string, string>()
    const verifyCalls: { sessionId: string; command: string }[] = []
    let nextVerifyOutcome: GoalLoopVerifyOutcome = {
      exitCode: 2,
      output: `${'x'.repeat(5_000)}\nFAIL src/parser.test.ts: expected 42 to equal 43`
    }

    const host = createTestHost(replies, async (sessionId, command) => {
      verifyCalls.push({ sessionId, command })
      return nextVerifyOutcome
    })
    const observedStatuses: string[] = []
    const coordinator = new GoalLoopCoordinator(host.adapter, {
      followUpDelayMs: 25,
      defaultMaxIterations: 3,
      onChanged: (event) => {
        if (event.state?.lastVerify) {
          observedStatuses.push(event.state.lastVerify.status)
        }
      }
    })

    const started = coordinator.start('sess-verify', 'Parser tests green', {
      verifyCommand: 'pnpm test parser'
    })
    expect(started.verifyCommand).toBe('pnpm test parser')
    expect(host.sentPrompts[0]?.text).toContain('pnpm test parser')

    // Even when the agent claims [GOAL_COMPLETE], non-zero exit code blocks completion.
    replies.set('sess-verify', `All done! ${GOAL_LOOP_COMPLETE_MARKER}`)
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-verify',
      turnId: 'turn-1',
      outcome: 'success'
    })
    expect(verifyCalls).toEqual([{ sessionId: 'sess-verify', command: 'pnpm test parser' }])
    expect(coordinator.get('sess-verify')?.status).toBe('active')
    expect(coordinator.get('sess-verify')?.lastVerify?.status).toBe('failed')
    expect(coordinator.get('sess-verify')?.lastVerify?.exitCode).toBe(2)
    expect(observedStatuses).toContain('running')
    expect(observedStatuses).toContain('failed')

    await vi.advanceTimersByTimeAsync(25)
    expect(coordinator.get('sess-verify')?.iteration).toBe(2)
    expect(host.sentPrompts).toHaveLength(2)
    const retryPrompt = host.sentPrompts[1]!.text
    expect(retryPrompt).toContain('exit code 2')
    expect(retryPrompt).toContain('pnpm test parser')
    expect(retryPrompt).toContain('FAIL src/parser.test.ts: expected 42 to equal 43')
    expect(retryPrompt).toContain('[...truncated...]')
    expect(truncateGoalVerifyOutput('a'.repeat(5_000), 4_000).length).toBeLessThanOrEqual(4_000)

    // Once the verify command exits 0 and the agent confirms, the goal completes cleanly.
    nextVerifyOutcome = { exitCode: 0, output: 'PASS src/parser.test.ts' }
    replies.set('sess-verify', `Fixed the parser bug. ${GOAL_LOOP_COMPLETE_MARKER}`)
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-verify',
      turnId: 'turn-2',
      outcome: 'success'
    })
    expect(coordinator.get('sess-verify')?.status).toBe('completed')
    expect(coordinator.get('sess-verify')?.lastVerify?.status).toBe('passed')
    expect(coordinator.get('sess-verify')?.lastVerify?.exitCode).toBe(0)

    coordinator.dispose()
  })

  it('queues verification follow-ups until confirmation, respects pause/resume/clear, and enforces iteration cap', async () => {
    vi.useFakeTimers()
    const replies = new Map<string, string>()
    const host = createTestHost(replies)
    const coordinator = new GoalLoopCoordinator(host.adapter, {
      followUpDelayMs: 50,
      defaultMaxIterations: 3
    })

    // Start sends Pass 1 immediately.
    const started = coordinator.start('sess-1', 'All unit tests pass')
    expect(started.status).toBe('active')
    expect(started.iteration).toBe(1)
    expect(started.maxIterations).toBe(3)
    expect(host.sentPrompts).toHaveLength(1)
    expect(host.sentPrompts[0]?.text).toContain('Pass 1 of 3')

    // Unconfirmed turn queues Pass 2 after delay.
    replies.set('sess-1', 'Still fixing one failing assertion.')
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-1',
      turnId: 'turn-1',
      outcome: 'success'
    })
    await vi.advanceTimersByTimeAsync(50)
    expect(coordinator.get('sess-1')?.iteration).toBe(2)
    expect(host.sentPrompts).toHaveLength(2)
    expect(host.sentPrompts[1]?.text).toContain('Pass 2 of 3')

    // Pausing prevents queued follow-up turns; resuming re-arms and advances to Pass 3.
    expect(coordinator.pause('sess-1')?.status).toBe('paused')
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-1',
      turnId: 'turn-2',
      outcome: 'success'
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(coordinator.get('sess-1')?.iteration).toBe(2)
    expect(host.sentPrompts).toHaveLength(2)

    expect(coordinator.resume('sess-1')?.status).toBe('active')
    await vi.advanceTimersByTimeAsync(50)
    expect(coordinator.get('sess-1')?.iteration).toBe(3)
    expect(host.sentPrompts).toHaveLength(3)

    // Reaching the safety cap stops automatically without sending Pass 4.
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-1',
      turnId: 'turn-3',
      outcome: 'success'
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(coordinator.get('sess-1')?.status).toBe('capped')
    expect(host.sentPrompts).toHaveLength(3)

    // Explicit completion confirmation stops cleanly before the cap.
    coordinator.start('sess-2', 'Build and lint pass')
    replies.set('sess-2', `Verified locally. ${GOAL_LOOP_COMPLETE_MARKER}`)
    await coordinator.handleTurnCompletion({
      sessionId: 'sess-2',
      turnId: 'turn-a',
      outcome: 'success'
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(coordinator.get('sess-2')?.status).toBe('completed')
    expect(host.sentPrompts).toHaveLength(4)

    // Session close and dispose clear all state and unsubscribe cleanly.
    coordinator.start('sess-3', 'Clean up')
    host.emitClosed('sess-3')
    expect(coordinator.get('sess-3')).toBeNull()

    coordinator.dispose()
    expect(host.unsubscribed).toHaveBeenCalledTimes(1)
    expect(coordinator.get('sess-1')).toBeNull()
  })
})
