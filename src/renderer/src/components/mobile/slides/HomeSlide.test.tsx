// @vitest-environment happy-dom

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HomeSlide } from './HomeSlide'

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, defaultValue: string) => defaultValue
}))

describe('HomeSlide', () => {
  afterEach(() => {
    cleanup()
  })

  it('shows the Feed page with the tabs the phone app has', () => {
    const { container } = render(<HomeSlide tapping={false} />)
    expect(container.querySelector('.mp-app-title')?.textContent).toBe('Feed')
    const tabs = [...container.querySelectorAll('.mp-tab-item')].map((tab) => tab.textContent)
    expect(tabs).toEqual(['Feed', 'Bots', 'Sessions', 'Usage', 'More'])
  })
})
