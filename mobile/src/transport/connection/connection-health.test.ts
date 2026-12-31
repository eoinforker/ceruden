import { describe, expect, it } from 'vitest'
import type { Translate } from '../../i18n/mobile-i18n'
import { classifyConnection } from './connection-health'

const t: Translate = (_key, defaultValue, options) => {
  let out = defaultValue
  if (options && typeof options === 'object') {
    for (const [k, v] of Object.entries(options)) {
      out = out.replaceAll(`{{${k}}}`, String(v))
    }
  }
  return out
}

describe('classifyConnection offline last-seen detail', () => {
  const now = 1_700_000_000_000

  it('reports relative last-seen minutes when Relay marks host offline', () => {
    const verdict = classifyConnection(
      {
        state: 'reconnecting',
        reconnectAttempts: 1,
        lastConnectedAt: now - 12 * 60_000,
        relayHostReachability: 'host-offline',
        hostName: 'MacBook Pro',
        nowMs: now
      },
      t
    )
    expect(verdict).toMatchObject({
      kind: 'unreachable',
      label: 'MacBook Pro is offline',
      detail: 'Last seen 12 min ago (asleep or offline)'
    })
  })

  it('formats hours and days for stale unreachable desktop hosts', () => {
    const hoursVerdict = classifyConnection(
      {
        state: 'reconnecting',
        reconnectAttempts: 12,
        lastConnectedAt: now - 2 * 3_600_000,
        nowMs: now
      },
      t
    )
    expect(hoursVerdict).toMatchObject({
      kind: 'unreachable',
      reason: 'stale',
      detail: 'Last seen 2 hr ago (asleep or offline)'
    })

    const daysVerdict = classifyConnection(
      {
        state: 'reconnecting',
        reconnectAttempts: 12,
        lastConnectedAt: now - 3 * 24 * 3_600_000,
        pendingPath: 'relay',
        nowMs: now
      },
      t
    )
    expect(daysVerdict).toMatchObject({
      kind: 'unreachable',
      reason: 'stale',
      detail: 'Last seen 3d ago (asleep or offline)'
    })
  })
})
