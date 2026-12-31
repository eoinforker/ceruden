import type { Repo } from '../../shared/repository/repo-types'

import { join } from 'node:path'

export const TEST_REPO_PATH = join('/test/repo')
export const TEST_WORKTREE_PATH = join('/test/worktree')
export const TEST_REPO_CERUDEN_YAML_PATH = join(TEST_REPO_PATH, 'ceruden.yaml')
export const TEST_WORKTREE_CERUDEN_YAML_PATH = join(TEST_WORKTREE_PATH, 'ceruden.yaml')
export const TEST_ISSUE_COMMAND_PATH = join(TEST_REPO_PATH, '.ceruden', 'issue-command')
export const TEST_GITIGNORE_PATH = join(TEST_REPO_PATH, '.gitignore')

export const makeHookTestRepo = (hookSettings?: unknown): Repo =>
  ({
    id: 'test-id',
    path: '/test/repo',
    displayName: 'Test Repo',
    badgeColor: '#000',
    addedAt: Date.now(),
    hookSettings
  }) as unknown as Repo
