import { createHash } from 'node:crypto'
import { getRuntimePathBasename } from '../../shared/file-access/cross-platform-path'
import { TERMINAL_GIT_CREDENTIAL_GUARD_POLICY_ENV } from '../../shared/shell/launch/terminal-git-credential-guard'
import type { WorkspaceHookOwner } from '../../shared/workspace-setup/hooks/workspace-hook-owner'
import { isFolderRepo } from '../../shared/repository/repo-kind'

export const WORKTREE_PORT_BASE_MIN = 3100
export const WORKTREE_PORT_BASE_MAX = 9900
export const WORKTREE_PORT_BASE_STEP = 10

const WORKTREE_PORT_SLOT_COUNT =
  Math.floor((WORKTREE_PORT_BASE_MAX - WORKTREE_PORT_BASE_MIN) / WORKTREE_PORT_BASE_STEP) + 1

/** Deterministically maps a worktree id or path onto a non-privileged 10-port block (`3100..9900`). */
export function allocateWorktreePortBase(seed: string): number {
  const normalized = seed.trim()
  if (normalized === '') {
    return WORKTREE_PORT_BASE_MIN
  }
  const digest = createHash('sha256').update(normalized).digest()
  const slot = digest.readUInt32BE(0) % WORKTREE_PORT_SLOT_COUNT
  return WORKTREE_PORT_BASE_MIN + slot * WORKTREE_PORT_BASE_STEP
}

/** Port base env vars for a worktree; preserves any user-configured `PORT`. */
export function getWorktreePortEnvVars(seed: string): Record<string, string> {
  const portBase = String(allocateWorktreePortBase(seed))
  return {
    CERUDEN_PORT_BASE: portBase,
    CONDUCTOR_PORT: portBase
  }
}

/** The workspace a hook runs for; folder workspaces share one directory, so the path can't name them. */
export type HookWorkspaceIdentity = {
  worktreeId: string
  /** Names a folder workspace; a worktree's name is its directory's. */
  displayName?: string
  workspacePath?: string
}

// Path-valued keys only, so WSL and posix-shell launches translate them; names are not paths.
export const SETUP_RUNNER_PATH_ENV_KEYS = [
  'CERUDEN_ROOT_PATH',
  'CERUDEN_WORKTREE_PATH',
  'CONDUCTOR_ROOT_PATH',
  'CONDUCTOR_WORKSPACE_PATH',
  'GHOSTX_ROOT_PATH'
] as const

export function getSetupEnvVars(
  repo: Pick<WorkspaceHookOwner, 'path' | 'kind'>,
  worktreePath: string,
  identity?: HookWorkspaceIdentity
): Record<string, string> {
  worktreePath = identity?.workspacePath ?? worktreePath
  const workspaceName =
    identity?.displayName && isFolderRepo(repo)
      ? identity.displayName
      : getRuntimePathBasename(worktreePath)
  const portSeed = identity?.worktreeId || worktreePath
  return {
    CERUDEN_ROOT_PATH: repo.path,
    CERUDEN_WORKTREE_PATH: worktreePath,
    CERUDEN_WORKSPACE_NAME: workspaceName,
    // Same values a pane sets, so `ceru worktree create` in the hook attaches to this workspace.
    ...(identity
      ? { CERUDEN_WORKSPACE_ID: identity.worktreeId, CERUDEN_WORKTREE_ID: identity.worktreeId }
      : {}),
    ...getWorktreePortEnvVars(portSeed),
    // Imported Conductor scripts read these names.
    CONDUCTOR_ROOT_PATH: repo.path,
    CONDUCTOR_WORKSPACE_PATH: worktreePath,
    CONDUCTOR_WORKSPACE_NAME: workspaceName,
    GHOSTX_ROOT_PATH: repo.path
  }
}

export function getSetupRunnerEnvVars(
  repo: WorkspaceHookOwner,
  worktreePath: string,
  identity?: HookWorkspaceIdentity
): Record<string, string> {
  return {
    ...getSetupEnvVars(repo, worktreePath, identity),
    // Unattended setup always needs credential protection, regardless of user opt-out.
    [TERMINAL_GIT_CREDENTIAL_GUARD_POLICY_ENV]: 'guard'
  }
}
