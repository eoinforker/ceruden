// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/ceruden-profiles/constants'
import { getDefaultOnboardingState } from '../../../../shared/onboarding/onboarding-defaults'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { useAppStore } from '@/store'
import { ASK_YOUR_OWN_AGENT_PROMPT } from './OnboardingFirstRunZeroAgent'
import { OnboardingFreshFirstRun } from './OnboardingFreshFirstRun'
import {
  clearOnboardingManualReopen,
  isFreshFirstRunOnboarding,
  showOnboardingFromRenderer
} from './show-onboarding-event'

const mockUseReadyAgents = vi.fn()
const mockFreeStarterStart = vi.fn()
const mockOnboardingUpdate = vi.fn()
const mockStartOnboardingAgent = vi.fn()

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (_key: string, fallback: string, params?: Record<string, unknown>) =>
    params
      ? Object.entries(params).reduce(
          (text, [k, v]) => text.replaceAll(`{{${k}}}`, String(v)),
          fallback
        )
      : fallback
}))

vi.mock('./use-ready-agents', () => ({
  useReadyAgents: (...args: unknown[]) => mockUseReadyAgents(...args)
}))

vi.mock('./use-free-starter-setup', () => ({
  useFreeStarterSetup: () => ({
    status: 'idle',
    error: null,
    start: mockFreeStarterStart
  })
}))

vi.mock('./use-onboarding-language-offer', () => ({
  useOnboardingLanguageOffer: () => null
}))

vi.mock('./use-found-projects', () => ({
  useFoundProjects: () => []
}))

vi.mock('./onboarding-start', () => ({
  startOnboardingAgent: (...args: unknown[]) => mockStartOnboardingAgent(...args)
}))

vi.mock('@/runtime/hosts/installation/use-managed-runtime-install', () => ({
  useManagedRuntimeInstall: () => ({ kind: 'inactive' })
}))

vi.mock('@/runtime/hosts/installation/managed-runtime-install-status', () => ({
  installManagedRuntime: vi.fn(async () => {}),
  cancelManagedRuntimeInstall: vi.fn(async () => {})
}))

const freshOnboarding = (): OnboardingState => getDefaultOnboardingState()

beforeEach(() => {
  clearOnboardingManualReopen()
  mockUseReadyAgents.mockReset()
  mockFreeStarterStart.mockReset()
  mockOnboardingUpdate.mockReset()
  mockStartOnboardingAgent.mockReset()
  mockOnboardingUpdate.mockImplementation(async (patch: Partial<OnboardingState>) => ({
    ...freshOnboarding(),
    ...patch,
    checklist: {
      ...freshOnboarding().checklist,
      ...patch.checklist
    }
  }))

  Object.defineProperty(window, 'api', {
    configurable: true,
    value: {
      onboarding: {
        update: mockOnboardingUpdate
      }
    }
  })

  useAppStore.setState({
    settings: getDefaultSettings('/fixture'),
    activeModal: 'none',
    updateSettings: vi.fn(async () => {}),
    updateSettingsOrThrow: vi.fn(async () => {}),
    openSettingsTarget: vi.fn(),
    openSettingsPage: vi.fn(),
    setContextualToursAutoEligible: vi.fn()
  })
})

afterEach(() => {
  cleanup()
  clearOnboardingManualReopen()
  useAppStore.setState(useAppStore.getInitialState(), true)
})

describe('OnboardingFreshFirstRun', () => {
  it('guides fresh users through Connect AI, Project, and Appearance steps when an agent is detected', async () => {
    const onOnboardingChange = vi.fn()
    mockUseReadyAgents.mockReturnValue({
      agent: 'claude',
      readyAgents: ['claude'],
      detecting: false,
      setAgent: vi.fn(),
      refreshAllAgents: vi.fn(async () => {})
    })

    render(
      <OnboardingFreshFirstRun
        onboarding={freshOnboarding()}
        onOnboardingChange={onOnboardingChange}
      />
    )

    expect(screen.getByRole('heading', { name: 'Welcome to Ceruden' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByRole('heading', { name: 'Pick a folder to work in' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Just chat for now' }))
    expect(screen.getByRole('heading', { name: 'Choose your look' })).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Start working/i }))
    })

    await waitFor(() => {
      expect(mockOnboardingUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'completed'
        })
      )
    })
    expect(onOnboardingChange).toHaveBeenCalledTimes(1)
  })

  it('shows the single 0-agent first-run screen with 3 cards, clipboard copy, installer expansion, and Skip for now', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })

    const onOnboardingChange = vi.fn()
    mockUseReadyAgents.mockReturnValue({
      agent: null,
      readyAgents: [],
      detecting: false,
      setAgent: vi.fn(),
      refreshAllAgents: vi.fn(async () => {})
    })

    render(
      <OnboardingFreshFirstRun
        onboarding={freshOnboarding()}
        onOnboardingChange={onOnboardingChange}
      />
    )

    expect(screen.getByRole('heading', { name: "Let's get you an agent" })).toBeTruthy()
    expect(screen.getByText('Recommended')).toBeTruthy()
    expect(document.body.textContent).not.toContain('—')

    fireEvent.click(screen.getByRole('button', { name: 'Start free (no account)' }))
    expect(mockFreeStarterStart).toHaveBeenCalledTimes(1)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Ask your own agent/i }))
    })
    expect(writeText).toHaveBeenCalledWith(ASK_YOUR_OWN_AGENT_PROMPT)
    expect(await screen.findByText('Copied')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Install or connect an agent/i }))
    expect(screen.getByRole('button', { name: 'Install Claude Code' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Codex' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Antigravity' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Gemini' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install Grok' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Install OpenCode' })).toBeTruthy()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }))
    })
    expect(mockOnboardingUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'dismissed'
      })
    )
    expect(onOnboardingChange).toHaveBeenCalledTimes(1)
  })

  it('marks manual Help > Setup Wizard reopens as non-fresh so the multi-step wizard is not auto-skipped', async () => {
    const fresh = freshOnboarding()
    expect(isFreshFirstRunOnboarding(fresh)).toBe(true)

    await showOnboardingFromRenderer()
    expect(isFreshFirstRunOnboarding(fresh)).toBe(false)
  })
})
