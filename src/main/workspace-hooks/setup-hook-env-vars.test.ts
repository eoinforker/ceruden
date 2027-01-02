import { describe, expect, it } from 'vitest'
import {
  allocateWorktreePortBase,
  getSetupEnvVars,
  WORKTREE_PORT_BASE_MAX,
  WORKTREE_PORT_BASE_MIN,
  WORKTREE_PORT_BASE_STEP
} from './setup-hook-env-vars'

describe('worktree port allocation & setup env vars', () => {
  it('allocates deterministic 10-port blocks in 3100..9900 and preserves user PORT', () => {
    const portA1 = allocateWorktreePortBase('repo-1::/worktrees/feature-a')
    const portA2 = allocateWorktreePortBase('repo-1::/worktrees/feature-a')
    const portB = allocateWorktreePortBase('repo-1::/worktrees/feature-b')

    expect(portA1).toBe(portA2)
    expect(portA1).toBeGreaterThanOrEqual(WORKTREE_PORT_BASE_MIN)
    expect(portA1).toBeLessThanOrEqual(WORKTREE_PORT_BASE_MAX)
    expect((portA1 - WORKTREE_PORT_BASE_MIN) % WORKTREE_PORT_BASE_STEP).toBe(0)
    expect(portB).toBeGreaterThanOrEqual(WORKTREE_PORT_BASE_MIN)
    expect(portB).toBeLessThanOrEqual(WORKTREE_PORT_BASE_MAX)
    expect((portB - WORKTREE_PORT_BASE_MIN) % WORKTREE_PORT_BASE_STEP).toBe(0)
    expect(portA1).not.toBe(portB)

    const env = getSetupEnvVars({ path: '/repo' }, '/worktrees/feature-a', {
      worktreeId: 'repo-1::/worktrees/feature-a'
    })
    expect(env.CERUDEN_PORT_BASE).toBe(String(portA1))
    expect(env.CONDUCTOR_PORT).toBe(String(portA1))
    expect(env.PORT).toBeUndefined()
  })
})
