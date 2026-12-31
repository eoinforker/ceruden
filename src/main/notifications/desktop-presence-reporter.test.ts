import { afterEach, expect, it, vi } from 'vitest'
import { startDesktopPresenceReporter } from './desktop-presence-reporter'

afterEach(() => {
  vi.useRealTimers()
})

it('avoids 5s polling wakeups when no remote target sources exist and arms on connect', () => {
  vi.useFakeTimers()
  let hasSources = false
  const listeners = new Set<() => void>()
  const notifySources = (): void => {
    for (const listener of listeners) {
      listener()
    }
  }
  const listTargets = vi.fn(() => [])

  const stop = startDesktopPresenceReporter({
    readAway: () => false,
    listTargets,
    hasTargetSources: () => hasSources,
    subscribeTargetSourcesChanged: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    subscribePowerEvents: () => () => {}
  })

  vi.advanceTimersByTime(60_000)
  expect(listTargets).not.toHaveBeenCalled()

  hasSources = true
  notifySources()
  expect(listTargets).toHaveBeenCalledTimes(1)

  vi.advanceTimersByTime(10_000)
  expect(listTargets).toHaveBeenCalledTimes(3)

  hasSources = false
  notifySources()
  const countAfterDisconnect = listTargets.mock.calls.length
  vi.advanceTimersByTime(60_000)
  expect(listTargets).toHaveBeenCalledTimes(countAfterDisconnect)

  stop()
})
