// @vitest-environment happy-dom
import type * as AppHttpLinkOpen from '@/lib/browser/navigation/app-http-link-open'
import type { ManagedRuntimeInstallObservation } from '@/runtime/hosts/installation/use-managed-runtime-install'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OnboardingHelperStep } from './OnboardingHelperStep'

const mockUseManagedRuntimeInstall =
  vi.fn<(target: unknown, agent: string, shown: boolean) => ManagedRuntimeInstallObservation>()
const mockInstallManagedRuntime = vi.fn<(...args: unknown[]) => Promise<void>>()

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string, params?: Record<string, unknown>) =>
    params
      ? Object.entries(params).reduce(
          (text, [k, v]) => text.replaceAll(`{{${k}}}`, String(v)),
          fallback
        )
      : fallback
}))

vi.mock('@/lib/browser/navigation/app-http-link-open', async (importOriginal) => {
  const actual = await importOriginal<typeof AppHttpLinkOpen>()
  return {
    ...actual,
    openAppHttpLink: vi.fn()
  }
})

vi.mock('@/runtime/hosts/installation/use-managed-runtime-install', () => ({
  useManagedRuntimeInstall: (target: unknown, agent: string, shown: boolean) =>
    mockUseManagedRuntimeInstall(target, agent, shown)
}))

vi.mock('@/runtime/hosts/installation/managed-runtime-install-status', () => ({
  installManagedRuntime: (...args: unknown[]) => mockInstallManagedRuntime(...args),
  cancelManagedRuntimeInstall: vi.fn(async () => {})
}))

beforeEach(() => {
  mockUseManagedRuntimeInstall.mockReset()
  mockInstallManagedRuntime.mockReset()
  mockUseManagedRuntimeInstall.mockReturnValue({ kind: 'inactive' })
  mockInstallManagedRuntime.mockResolvedValue(undefined)
})

afterEach(cleanup)

describe('OnboardingHelperStep', () => {
  it('shows Start free (no account) in plain English and honest Install buttons for all 6 agents when none are ready', () => {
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
    expect(document.body.textContent).not.toContain('OpenCode Zen')
    expect(document.body.textContent).not.toContain('—')

    const freeButton = screen.getByRole('button', { name: 'Start free (no account)' })
    fireEvent.click(freeButton)
    expect(start).toHaveBeenCalledTimes(1)

    expect(screen.getByRole('button', { name: 'Install Claude Code' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Codex' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Antigravity' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Gemini' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Grok' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install OpenCode' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Connect Codex' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Connect Gemini' })).toBeNull()
  })

  it('triggers Ceruden managed runtime install when available for an agent', () => {
    const subject = { target: { kind: 'local' as const }, runtimeId: null, agent: 'claude' }
    mockUseManagedRuntimeInstall.mockImplementation((_target, agent) =>
      agent === 'claude'
        ? {
            kind: 'active',
            subject,
            removable: true,
            snapshot: {
              kind: 'known',
              state: {
                agent: 'claude',
                revision: 1,
                available: true,
                version: '1.0.0',
                installedVersion: null,
                installedCurrent: false,
                source: null,
                operation: null
              }
            }
          }
        : { kind: 'inactive' }
    )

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
          freeStarter: { status: 'idle', error: null, start: vi.fn() }
        }}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Install Claude Code' }))
    expect(mockInstallManagedRuntime).toHaveBeenCalledWith(subject)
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
      'Setting up your free AI agent (no account needed)'
    )
  })

  it('shows graceful offline error with retry when setup fails', () => {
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

  it('leads with Start chatting, keeps specialist bots and terminal tucked in a disclosure, and always shows Add another agent', () => {
    render(
      <OnboardingHelperStep
        helper="chat"
        botsEnabled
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

    expect(screen.getByRole('radio', { name: /Start chatting/ })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: /terminal/i })).toBeNull()

    const addAnother = screen.getByRole('button', { name: 'Add another agent' })
    expect(addAnother).toBeTruthy()
    fireEvent.click(addAnother)
    expect(screen.getByRole('button', { name: 'Install Codex' })).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Or start with a specialist bot or terminal' })
    )
    expect(screen.getByRole('radio', { name: /terminal/i })).toBeTruthy()
  })
})
