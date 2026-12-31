import { afterEach, expect, it, vi } from 'vitest'
import {
  AGENT_SESSION_DELTA_COALESCE_MS,
  createAgentSessionDeltaCoalescer
} from './agent-session-delta-coalescer'

afterEach(() => {
  vi.useRealTimers()
})

it('emits the first delta immediately when leadingFirst is enabled and coalesces subsequent deltas', () => {
  vi.useFakeTimers()
  const emitted: string[] = []
  const coalescer = createAgentSessionDeltaCoalescer({
    leadingFirst: true,
    emit: (_key, text) => {
      emitted.push(text)
    }
  })

  coalescer.append('reply-1', 'Hello')
  expect(emitted).toEqual(['Hello'])

  coalescer.append('reply-1', ' ')
  coalescer.append('reply-1', 'world')
  expect(emitted).toEqual(['Hello'])

  vi.advanceTimersByTime(AGENT_SESSION_DELTA_COALESCE_MS)
  expect(emitted).toEqual(['Hello', 'Hello world'])

  coalescer.dispose()
})
