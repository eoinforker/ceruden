import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockStarterWorkspaceId = vi.fn<(...args: unknown[]) => Promise<string | null>>()
const mockLaunchOnboardingCompletionAgent = vi.fn<(...args: unknown[]) => Promise<void>>()
const mockToastError = vi.fn()

vi.mock('@/lib/agent-session/launch/thread-place', () => ({
  isStarterProject: () => false,
  starterWorkspaceId: (...args: unknown[]) => mockStarterWorkspaceId(...args)
}))

vi.mock('./onboarding-completion-agent-launch', () => ({
  launchOnboardingCompletionAgent: (...args: unknown[]) =>
    mockLaunchOnboardingCompletionAgent(...args)
}))

vi.mock('sonner', () => ({
  toast: { error: (...args: unknown[]) => mockToastError(...args) }
}))

vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      activeWorktreeId: null,
      repos: [],
      worktreesByRepo: {},
      allWorktrees: () => [{ id: 'starter-wt-1', repoId: 'home-repo', hostId: 'local' }]
    })
  }
}))

import { startOnboardingAgent } from './onboarding-start'

beforeEach(() => {
  mockStarterWorkspaceId.mockReset()
  mockLaunchOnboardingCompletionAgent.mockReset()
  mockToastError.mockReset()
})

describe('startOnboardingAgent', () => {
  it('resolves or creates the starter workspace when starting from nothing so the first prompt is never dropped', async () => {
    mockStarterWorkspaceId.mockResolvedValue('starter-wt-1')
    mockLaunchOnboardingCompletionAgent.mockResolvedValue(undefined)

    await startOnboardingAgent('claude', null, 'Build a landing page')

    expect(mockStarterWorkspaceId).toHaveBeenCalledTimes(1)
    expect(mockLaunchOnboardingCompletionAgent).toHaveBeenCalledWith(
      'starter-wt-1',
      'claude',
      'local',
      'Build a landing page'
    )
    expect(mockToastError).not.toHaveBeenCalled()
  })

  it('surfaces an error toast instead of silently dropping the prompt if no starter workspace can be created', async () => {
    mockStarterWorkspaceId.mockResolvedValue(null)

    await startOnboardingAgent('claude', null, 'Build a landing page')

    expect(mockLaunchOnboardingCompletionAgent).not.toHaveBeenCalled()
    expect(mockToastError).toHaveBeenCalledTimes(1)
  })
})
