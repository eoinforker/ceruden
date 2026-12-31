// @vitest-environment happy-dom

import type React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HelpMenuItems } from './HelpMenuItems'

const openHelpLink = vi.hoisted(() => vi.fn())

vi.mock('./help-link-open', () => ({
  openHelpLink
}))

vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenuItem: ({
    children,
    disabled,
    onSelect
  }: {
    children: React.ReactNode
    disabled?: boolean
    onSelect?: () => void
  }) => (
    <button type="button" disabled={disabled} onClick={() => onSelect?.()}>
      {children}
    </button>
  ),
  DropdownMenuSeparator: () => <hr />
}))

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, defaultValue: string) => defaultValue
}))

vi.mock('@/store/use-app-store-keys', () => ({
  useAppStoreKey: () => ({ state: 'idle' })
}))

vi.mock('@/store/actions', () => ({
  appStoreActions: {
    openSettingsPage: vi.fn(),
    openSettingsTarget: vi.fn()
  }
}))

describe('HelpMenuItems', () => {
  afterEach(() => {
    cleanup()
    openHelpLink.mockReset()
  })

  it('links to Ceruden resources and omits Ceruden Discord and @ceruden_build links', () => {
    render(
      <HelpMenuItems
        milestones={null}
        dividers="default"
        isRestartingCeruden={false}
        onRestartCeruden={vi.fn()}
        onOpenFeedback={vi.fn()}
        lastShowOnboardingAtRef={{ current: 0 }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Docs' }))
    fireEvent.click(screen.getByRole('button', { name: 'Changelog' }))
    fireEvent.click(screen.getByRole('button', { name: 'GitHub' }))
    fireEvent.click(screen.getByRole('button', { name: 'GitHub issues' }))

    expect(openHelpLink.mock.calls.map(([url]) => url)).toEqual([
      'https://ceruden.com/docs/',
      'https://github.com/eoinforker/ceruden/releases',
      'https://github.com/eoinforker/ceruden',
      'https://github.com/eoinforker/ceruden/issues'
    ])
    expect(screen.queryByRole('button', { name: 'Discord' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'X' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Restart Ceruden' })).toBeTruthy()
  })
})
