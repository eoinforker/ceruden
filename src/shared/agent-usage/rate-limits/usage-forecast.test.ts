import { describe, expect, it } from 'vitest'
import { forecastUsageWindow } from './usage-forecast'

const HOUR = 3_600_000
const WEEK_MINUTES = 10_080
// The week opened at 0 and resets at hour 168.
const week = (usedPercent: number) => ({
  usedPercent,
  windowMinutes: WEEK_MINUTES,
  resetsAt: 168 * HOUR
})

describe('forecastUsageWindow', () => {
  it('names the hour a window runs dry when that comes before the reset', () => {
    expect(forecastUsageWindow(week(80), 80 * HOUR, 81 * HOUR)).toEqual({
      kind: 'runs-out',
      at: 100 * HOUR
    })
  })

  it('warns early when a fresh window is already going fast', () => {
    expect(forecastUsageWindow(week(50), 10 * HOUR, 10 * HOUR)).toEqual({
      kind: 'runs-out',
      at: 20 * HOUR
    })
  })

  it('names what is left when the pace outlasts the window', () => {
    expect(forecastUsageWindow(week(25), 84 * HOUR, 84 * HOUR)).toEqual({
      kind: 'lasts',
      sparePercent: 50
    })
  })

  it.each([
    ['too early in the window', week(9), 10 * HOUR, 10 * HOUR],
    ['almost nothing used', week(2), 84 * HOUR, 84 * HOUR],
    ['already spent', week(100), 84 * HOUR, 84 * HOUR],
    ['reset already passed', week(50), 84 * HOUR, 169 * HOUR],
    ['reading older than its own forecast', week(80), 80 * HOUR, 120 * HOUR],
    ['reading from before the window opened', week(50), -HOUR, HOUR],
    ['no reset time', { ...week(50), resetsAt: null }, 84 * HOUR, 84 * HOUR],
    ['approximate billing month', { ...week(50), windowMinutes: 43_200 }, 84 * HOUR, 84 * HOUR]
  ])('says nothing when it would be a guess: %s', (_name, window, readAt, now) => {
    expect(forecastUsageWindow(window, readAt, now)).toBeNull()
  })
})
