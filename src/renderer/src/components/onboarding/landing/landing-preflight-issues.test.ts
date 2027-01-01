import { describe, expect, it } from 'vitest'
import { getLandingPreflightIssues, hasGitBackedProject } from './landing-preflight-issues'

const identityTranslate = (_key: string, fallback: string): string => fallback

describe('getLandingPreflightIssues', () => {
  it('hides Git is not installed when the user has no git repository', () => {
    const issues = getLandingPreflightIssues(
      { git: { installed: false }, gh: { installed: false, authenticated: false } },
      { hasGitHubBackedProject: false, hasGitProject: false },
      identityTranslate
    )

    expect(issues).toEqual([])
  })

  it('shows Git is not installed as dismissible when the user has a git repository', () => {
    const issues = getLandingPreflightIssues(
      { git: { installed: false }, gh: { installed: true, authenticated: true } },
      { hasGitHubBackedProject: false, hasGitProject: true },
      identityTranslate
    )

    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ id: 'git', dismissible: true })
  })

  it('distinguishes folder workspaces from git repositories', () => {
    expect(
      hasGitBackedProject([
        {
          id: 'home',
          path: '/tmp/Home',
          displayName: 'Home',
          badgeColor: '#000',
          addedAt: 0,
          kind: 'folder'
        }
      ])
    ).toBe(false)
    expect(
      hasGitBackedProject([
        {
          id: 'app',
          path: '/tmp/app',
          displayName: 'app',
          badgeColor: '#000',
          addedAt: 0,
          kind: 'git'
        }
      ])
    ).toBe(true)
  })
})
