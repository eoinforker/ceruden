// @vitest-environment happy-dom
import { act } from 'react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { describe, expect, it, vi } from 'vitest'
import { formatPrepaidBalanceSummary } from '../../../src/shared/agent-usage/display/prepaid-balance-format'
import type { ProviderRateLimits } from './accounts-snapshot'

vi.mock('react-native', () => vi.importActual('react-native-web'))
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null }
}))

import { ProviderUsageWindows } from './ProviderUsageWindows'
import { AccountUsageLine } from '../session/native-chat/transcript/notices/MobileAccountUsageLine'

function renderTree(element: React.JSX.Element): string {
  let tree: ReactTestRenderer
  act(() => {
    tree = create(element)
  })
  const text = JSON.stringify(tree!.toJSON())
  act(() => {
    tree!.unmount()
  })
  return text
}

const balance = {
  available: true,
  entries: [{ currencyCode: 'USD', total: 12.5, granted: 2.5, toppedUp: 10 }]
}

const base: ProviderRateLimits = {
  provider: 'antigravity',
  status: 'ok',
  session: null,
  weekly: null,
  updatedAt: 1,
  error: null
}

describe('mobile prepaidBalance rendering', () => {
  it('renders ProviderBalanceRows both alone and alongside quota bars', () => {
    const formatted = formatPrepaidBalanceSummary(balance)
    const balanceOnly = renderTree(
      <ProviderUsageWindows limits={{ ...base, prepaidBalance: balance }} now={100} />
    )
    expect(balanceOnly).toContain(formatted)

    const withQuota = renderTree(
      <ProviderUsageWindows
        limits={{
          ...base,
          session: { usedPercent: 40, windowMinutes: 300, resetsAt: null, resetDescription: null },
          prepaidBalance: balance
        }}
        now={100}
      />
    )
    expect(withQuota).toContain('5h')
    expect(withQuota).toContain(formatted)
  })

  it('renders prepaidBalance summary in AccountUsageLine and ignores NaN usedPercent', () => {
    const formatted = formatPrepaidBalanceSummary(balance)
    const line = renderTree(
      <AccountUsageLine limits={{ ...base, prepaidBalance: balance }} now={100} />
    )
    expect(line).toContain(formatted)

    const nanOnly = renderTree(
      <AccountUsageLine
        limits={{
          ...base,
          session: {
            usedPercent: Number.NaN,
            windowMinutes: 300,
            resetsAt: null,
            resetDescription: null
          }
        }}
        now={100}
      />
    )
    expect(nanOnly).toBe('null')
  })
})
