import { expect, it } from 'vitest'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { getStatusBarUsageSections } from './status-bar-usage-sections'

const bucket = (name: string, usedPercent: number) => ({
  name,
  usedPercent,
  windowMinutes: 0,
  resetsAt: null,
  resetDescription: null
})

it('shows a Copilot Free chat headline in Detailed mode when there is no AIC bucket (#56769)', () => {
  const free: ProviderRateLimits = {
    provider: 'copilot',
    status: 'ok',
    session: null,
    weekly: null,
    monthly: null,
    buckets: [bucket('Chat', 10), bucket('Completions', 2)],
    updatedAt: 1,
    error: null
  }
  expect(
    getStatusBarUsageSections(free, 'verbose').map((s) => [s.label, s.window.usedPercent])
  ).toEqual([['Chat', 10]])
})

it('keeps the shared fixed-window label when a verbose reset timestamp is invalid', () => {
  const usage: ProviderRateLimits = {
    provider: 'claude',
    status: 'ok',
    session: null,
    weekly: { ...bucket('Weekly', 10), windowMinutes: 10_080, resetsAt: Infinity },
    updatedAt: 1,
    error: null
  }
  const frenchWeek = (_key: string, fallback: string): string =>
    fallback === 'wk' ? 'sem.' : fallback
  expect(getStatusBarUsageSections(usage, 'verbose', frenchWeek)[0]?.label).toBe('wk')
})

it('shows newer Gemini buckets, omits 0m for unknown-length windows, and deduplicates bucket keys', () => {
  const gemini: ProviderRateLimits = {
    provider: 'gemini',
    status: 'ok',
    session: { ...bucket('Session', 40), windowMinutes: 0, resetsAt: null },
    weekly: null,
    buckets: [bucket('3.1 Pro', 40), bucket('3.0 Flash', 20), bucket('Pro', 50), bucket('Pro', 10)],
    updatedAt: 1,
    error: null
  }
  expect(getStatusBarUsageSections(gemini, 'verbose').map((s) => [s.key, s.label])).toEqual([
    ['3.1 Pro', '3.1 Pro'],
    ['3.0 Flash', '3.0 Flash'],
    ['Pro', 'Pro'],
    ['Pro:1', 'Pro']
  ])

  const fallback: ProviderRateLimits = {
    ...gemini,
    buckets: [bucket('4 Neon', 40)]
  }
  expect(getStatusBarUsageSections(fallback, 'verbose').map((s) => s.label)).toEqual([''])
})
