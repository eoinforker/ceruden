import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseGoalLoopCommand } from '../../../shared/native-chat/goal-loop-types'
import {
  GoalLoopCoordinator,
  type GoalLoopHostAdapter,
  type GoalLoopTurnCompletion
} from './goal-loop-coordinator'
import { GOAL_LOOP_COMPLETE_MARKER, isGoalCriteriaConfirmed } from './goal-loop-policy'

function createTestHost(assistantReplies: Map<string, string>) {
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
    readLastAssistantText: async (sessionId) => assistantReplies.get(sessionId) ?? null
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

  it('parses /goal command variants and rejects negated completion claims', () => {
    expect(parseGoalLoopCommand('/goal fix failing tests')).toEqual({
      kind: 'start',
      criteria: 'fix failing tests'
    })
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
