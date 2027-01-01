import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { projectHostSetupProjectionFromRepos } from '../../../../../shared/project/host-setup/project-host-setup-projection'
import { isGitRepoKind } from '../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../shared/repository/repo-types'

export type PreflightIssue = {
  id: string
  title: string
  description: string
  fixLabel: string
  /** Absent when Ceruden can fix it in place. */
  fixUrl?: string
  /** Every preflight nudge is dismissible so non-git users are never stuck with a permanent banner. */
  dismissible?: boolean
}

export type LandingPreflightStatus = {
  git: { installed: boolean }
  gh: { installed: boolean; authenticated: boolean }
}

export type LandingPreflightIssueOptions = {
  hasGitHubBackedProject: boolean
  hasGitProject?: boolean
}

export function hasGitBackedProject(repos: readonly Repo[]): boolean {
  return repos.some((repo) => isGitRepoKind(repo))
}

export function hasGitHubBackedProject(repos: readonly Repo[]): boolean {
  const projection = projectHostSetupProjectionFromRepos(repos)
  return projection.projects.some((project) => project.providerIdentity?.provider === 'github')
}

export function getLandingPreflightIssues(
  status: LandingPreflightStatus,
  options: LandingPreflightIssueOptions,
  t: Translate = translate
): PreflightIssue[] {
  const issues: PreflightIssue[] = []
  const needsGit = options.hasGitProject ?? options.hasGitHubBackedProject

  if (!status.git.installed && needsGit) {
    issues.push({
      id: 'git',
      title: t('auto.components.Landing.e5b7296d9d', 'Git is not installed'),
      description: t(
        'auto.components.Landing.b673e7cf1b',
        'Git is required for Git projects, source control, and workspace management.'
      ),
      fixLabel: t('auto.components.Landing.installGit', 'Install Git'),
      fixUrl: 'https://git-scm.com/downloads',
      dismissible: true
    })
  }

  // Only nudge GitHub CLI setup when a GitHub-backed project can use it.
  if (!options.hasGitHubBackedProject) {
    return issues
  }

  if (!status.gh.installed) {
    issues.push({
      id: 'gh',
      title: t('auto.components.Landing.5beaef5f9e', 'GitHub CLI is not installed'),
      description: t(
        'auto.components.Landing.73e1ad4282',
        'Ceruden uses the GitHub CLI (gh) to show pull requests, issues, and checks.'
      ),
      fixLabel: t('auto.components.Landing.installGitHubCli', 'Install GitHub CLI'),
      fixUrl: 'https://cli.github.com',
      dismissible: true
    })
  } else if (!status.gh.authenticated) {
    issues.push({
      id: 'gh-auth',
      title: t('landing.githubSignedOut', 'GitHub is signed out'),
      description: t(
        'landing.githubSignedOutDetail',
        'Sign in to see pull requests, issues and checks.'
      ),
      fixLabel: t('auto.components.onboarding.IntegrationsStep.d6e5dba05a', 'Sign in'),
      dismissible: true
    })
  }

  return issues
}
