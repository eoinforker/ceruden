// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/ceruden-profiles/constants'
import { getDefaultOnboardingState } from '../../../../shared/onboarding/onboarding-defaults'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { useAppStore } from '@/store'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { FoundProject } from './found-projects'
import { ASK_YOUR_OWN_AGENT_PROMPT } from './OnboardingFirstRunZeroAgent'
import { OnboardingFreshFirstRun } from './OnboardingFreshFirstRun'
import { normalizeOnboardingProjectPath } from './OnboardingGuidedSteps'
import {
  clearOnboardingManualReopen,
  isFreshFirstRunOnboarding,
  showOnboardingFromRenderer
} from './show-onboarding-event'

const mockUseReadyAgents = vi.fn()
const mockFreeStarterStart = vi.fn()
const mockFreeStarterStatus: { current: 'idle' | 'setting_up' | 'error' } = { current: 'idle' }
const mockFoundProjects = vi.fn<() => FoundProject[]>(() => [])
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
    status: mockFreeStarterStatus.current,
    error: null,
    start: mockFreeStarterStart
  })
}))

vi.mock('./use-onboarding-language-offer', () => ({
  useOnboardingLanguageOffer: () => null
}))

vi.mock('./use-found-projects', () => ({
  useFoundProjects: () => mockFoundProjects()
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
  mockFreeStarterStatus.current = 'idle'
  mockFoundProjects.mockReset()
  mockFoundProjects.mockReturnValue([])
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
  it('guides fresh users through Connect AI, Project (deduped), and Appearance, launching the picked project on Finish', async () => {
    const existingRepo: Repo = {
      id: 'repo-acme',
      path: '/Users/sam/acme-web',
      displayName: 'acme-web',
      badgeColor: '#0a6496',
      addedAt: 1
    }
    useAppStore.setState({ repos: [existingRepo] })
    mockFoundProjects.mockReturnValue([
      {
        path: '/Users/sam/acme-web/',
        name: 'acme-web',
        agents: ['claude'],
        chats: [{ id: '1', title: 'Fix build', agent: 'claude', at: 100 }],
        lastTitle: 'Fix build'
      },
      {
        path: '/Users/sam/other-repo',
        name: 'other-repo',
        agents: ['claude'],
        chats: [{ id: '2', title: 'Add tests', agent: 'claude', at: 90 }],
        lastTitle: 'Add tests'
      }
    ])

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
    // Duplicate found project matching existing repo path (with trailing slash) is deduplicated.
    expect(screen.getAllByRole('button', { name: /acme-web/i })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /other-repo/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /acme-web/i }))
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }))
    expect(screen.getByRole('heading', { name: 'Choose your look' })).toBeTruthy()
    expect(screen.getByText('Follows your system light and dark mode')).toBeTruthy()
    expect(document.body.textContent).not.toContain('macOS')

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
    expect(mockStartOnboardingAgent).toHaveBeenCalledWith('claude', existingRepo)
    expect(onOnboardingChange).toHaveBeenCalledTimes(1)
  })

  it('normalizes Windows and POSIX project paths consistently for deduplication', () => {
    expect(normalizeOnboardingProjectPath('C:\\Users\\Sam\\Acme-Web\\')).toBe(
      normalizeOnboardingProjectPath('c:/users/sam/acme-web')
    )
    expect(normalizeOnboardingProjectPath('/Users/sam/acme-web///')).toBe('/Users/sam/acme-web')
  })

  it('shows the single 0-agent first-run screen with distinct card title and CTA, clipboard copy, installer expansion, and Skip for now', async () => {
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
    expect(screen.getByText('Instant free agent')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Start free — no account' }))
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
