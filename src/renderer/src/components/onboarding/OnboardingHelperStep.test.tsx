// @vitest-environment happy-dom
import type * as AppHttpLinkOpen from '@/lib/browser/navigation/app-http-link-open'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { OnboardingHelperStep } from './OnboardingHelperStep'

afterEach(cleanup)

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string) => fallback
}))

vi.mock('@/lib/browser/navigation/app-http-link-open', async (importOriginal) => {
  const actual = await importOriginal<typeof AppHttpLinkOpen>()
  return {
    ...actual,
    openAppHttpLink: vi.fn()
  }
})

describe('OnboardingHelperStep zero-subscription free starter', () => {
  it('shows Start free (no account) when zero agents are ready and only triggers on click', () => {
    const start = vi.fn()
    const checkAgain = vi.fn()
    render(
      <OnboardingHelperStep
        helper="chat"
        botsEnabled={false}
        asksFirst
        onHelperChange={vi.fn()}
        choice={{
          agent: null,
          agents: [],
          checking: false,
          setAgent: vi.fn(),
          checkAgain,
          freeStarter: { status: 'idle', error: null, start }
        }}
      />
    )

    expect(start).not.toHaveBeenCalled()
    const freeButton = screen.getByRole('button', { name: 'Start free (no account)' })
    fireEvent.click(freeButton)
    expect(start).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'How to install' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Connect Codex' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Connect Gemini' })).toBeTruthy()
  })

  it('shows non-blocking progress while free starter setup is running', () => {
    render(
      <OnboardingHelperStep
        helper="chat"
        botsEnabled={false}
        asksFirst
        onHelperChange={vi.fn()}
        choice={{
          agent: null,
          agents: [],
          checking: false,
          setAgent: vi.fn(),
          checkAgain: vi.fn(),
          freeStarter: { status: 'setting_up', error: null, start: vi.fn() }
        }}
      />
    )

    expect(screen.getByRole('status').textContent).toContain(
      'Setting up OpenCode free starter (no account needed)'
    )
  })

  it('shows graceful offline error with retry and fallback buttons when setup fails', () => {
    const start = vi.fn()
    render(
      <OnboardingHelperStep
        helper="chat"
        botsEnabled={false}
        asksFirst
        onHelperChange={vi.fn()}
        choice={{
          agent: null,
          agents: [],
          checking: false,
          setAgent: vi.fn(),
          checkAgain: vi.fn(),
          freeStarter: {
            status: 'error',
            error: 'You appear to be offline.',
            start
          }
        }}
      />
    )

    expect(screen.getByRole('alert').textContent).toContain('You appear to be offline.')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('leaves existing Claude/Codex users untouched when an agent is already detected', () => {
    render(
      <OnboardingHelperStep
        helper="chat"
        botsEnabled={false}
        asksFirst
        onHelperChange={vi.fn()}
        choice={{
          agent: 'claude',
          agents: ['claude'],
          checking: false,
          setAgent: vi.fn(),
          checkAgain: vi.fn(),
          freeStarter: { status: 'idle', error: null, start: vi.fn() }
        }}
      />
    )

    expect(screen.queryByRole('button', { name: 'Start free (no account)' })).toBeNull()
  })
})
