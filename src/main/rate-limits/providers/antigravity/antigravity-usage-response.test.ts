import { expect, it } from 'vitest'
import {
  parseAntigravityUsageEnvelope,
  projectAntigravityUsageLimits,
  stdoutShowsModelTurn
} from './antigravity-usage-response'

it('reads agy zero-value reset times on unused windows as no reset time', () => {
  const bucket = (id: string, window: string, reset_time: string) => ({
    id,
    name: window === '5h' ? 'Five Hour Limit Remaining' : 'Weekly Limit Remaining',
    window,
    remaining_fraction: 1,
    reset_time
  })
  const reading = parseAntigravityUsageEnvelope({
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        groups: [
          {
            name: 'Claude and GPT models',
            buckets: [
              bucket('3p-weekly', 'weekly', '2026-12-10T12:00:00Z'),
              bucket('3p-5h', '5h', '1970-01-01T00:00:00Z')
            ]
          },
          { name: 'Gemini Models', buckets: [bucket('gemini-5h', '5h', '0001-01-01T00:00:00Z')] }
        ]
      }
    }
  })

  expect(reading?.buckets.map(({ id, resetsAt }) => ({ id, resetsAt }))).toEqual([
    { id: '3p-weekly', resetsAt: Date.UTC(2026, 11, 10, 12) },
    { id: '3p-5h', resetsAt: null },
    { id: 'gemini-5h', resetsAt: null }
  ])
  expect(reading?.session?.resetsAt).toBeNull()
})

it('parses and projects optional prepaidBalance / Workspace AI Credits without groups', () => {
  const reading = parseAntigravityUsageEnvelope({
    status: 'SUCCESS',
    command: {
      name: 'usage',
      data: {
        description: 'Workspace AI Credits',
        prepaid_balance: {
          available: true,
          entries: [{ currency_code: 'usd', total: '42.50', granted: 10, topped_up: 32.5 }]
        }
      }
    }
  })
  expect(reading).toEqual({
    session: null,
    weekly: null,
    buckets: [],
    description: 'Workspace AI Credits',
    prepaidBalance: {
      available: true,
      entries: [{ currencyCode: 'USD', total: 42.5, granted: 10, toppedUp: 32.5 }]
    }
  })
  expect(projectAntigravityUsageLimits(reading!, 123).prepaidBalance).toEqual(
    reading!.prepaidBalance
  )
  expect(
    parseAntigravityUsageEnvelope({
      status: 'SUCCESS',
      command: { name: 'usage', data: { prepaid_balance: {} } }
    })
  ).toBeNull()

  const env = (data: Record<string, unknown>) =>
    parseAntigravityUsageEnvelope({ status: 'SUCCESS', command: { name: 'usage', data } })
  expect(env({ prepaidBalance: { amount: 12.5, currency: 'usd' } })?.prepaidBalance).toEqual({
    available: true,
    entries: [{ currencyCode: 'USD', total: 12.5, granted: 0, toppedUp: 0 }]
  })
  expect(
    env({
      prepaid_balance: {
        is_available: true,
        balance_infos: [
          {
            currency: 'USD',
            total_balance: '10.00',
            granted_balance: '2.00',
            topped_up_balance: '8.00'
          },
          { currency: 'usd', total_balance: '99.00' },
          { currency: 'EUR', total_balance: '0x10' },
          { currency: '   ', total_balance: '5.00' }
        ]
      }
    })?.prepaidBalance
  ).toEqual({
    available: true,
    entries: [{ currencyCode: 'USD', total: 10, granted: 2, toppedUp: 8 }]
  })
  expect(
    env({ prepaid_balance: { is_available: true, balance_infos: [{ currency: '  ', total: 1 }] } })
  ).toBeNull()
  expect(env({ prepaid_balance: { available: false } })?.prepaidBalance).toEqual({
    available: false,
    entries: []
  })
  expect(
    env({ prepaid_balance: {}, ai_credits: { currency_code: 'GBP', amount: 10 } })?.prepaidBalance
  ).toEqual({
    available: true,
    entries: [{ currencyCode: 'GBP', total: 10, granted: 0, toppedUp: 0 }]
  })
  const many = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'SEK', 'NOK'].map((c) => ({
    currency: c,
    total: 1
  }))
  expect(env({ prepaid_balance: { entries: many } })?.prepaidBalance?.entries).toHaveLength(8)
})

it('treats denied_actions envelopes as a billed model turn (#13023)', () => {
  expect(
    stdoutShowsModelTurn(
      'jetski: auto-denied\n{"status":"SUCCESS","response":"","denied_actions":[{"action":"command","display_name":"RunCommand"}]}\n'
    )
  ).toBe(true)
  expect(stdoutShowsModelTurn('{"status":"SUCCESS","denied_actions":[]}\n')).toBe(false)
})
