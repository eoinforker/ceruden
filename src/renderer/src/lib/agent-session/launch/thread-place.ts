// Where a new thread goes: a project's open workspace, or the starter workspace for a chat with no project.
import { useAppStore } from '@/store/index'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import {
  isStarterProjectName,
  isStarterWorkspace,
  STARTER_WORKSPACE_NAME
} from '../../../../../shared/folder-workspaces/starter-workspace'
import { isFolderRepo } from '../../../../../shared/repository/repo-kind'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'

const STARTER_NAME_TRIES = 20

/** The project's workspace on screen, else its main checkout. */
function listedWorkspace(repo: Repo): Worktree | undefined {
  const state = useAppStore.getState()
  const hostId = getRepoExecutionHostId(repo)
  const candidates = state
    .allWorktrees()
    .filter(
      (entry) =>
        entry.repoId === repo.id &&
        !entry.isArchived &&
        (entry.hostId === undefined || entry.hostId === hostId)
    )
  return (
    candidates.find((entry) => entry.id === state.activeWorktreeId) ??
    candidates.find((entry) => entry.isMainWorktree) ??
    candidates[0]
  )
}

async function workspaceOfProject(repo: Repo): Promise<Worktree | undefined> {
  const known = listedWorkspace(repo)
  if (known) {
    return known
  }
  // A project never unfolded this session has no workspaces listed yet.
  await useAppStore
    .getState()
    .fetchWorktrees(repo.id)
    .catch(() => false)
  return listedWorkspace(repo)
}

/** The project behind "No project", as far as its listed workspaces tell. */
export function isStarterProject(repo: Repo): boolean {
  if (!isFolderRepo(repo) || !isStarterProjectName(repo.displayName)) {
    return false
  }
  const workspace = listedWorkspace(repo)
  return (
    !workspace ||
    isStarterWorkspace({ project: repo.displayName, workspace: workspace.displayName })
  )
}

async function findStarterWorkspace(preferredHost?: ExecutionHostId): Promise<string | null> {
  const hostRank = (repo: Repo): number => {
    const hostId = getRepoExecutionHostId(repo)
    return hostId === preferredHost ? 0 : hostId === 'local' ? 1 : 2
  }
  const candidates = useAppStore
    .getState()
    .repos.filter(isStarterProject)
    .sort((a, b) => hostRank(a) - hostRank(b))
  for (const repo of candidates) {
    const workspace = await workspaceOfProject(repo)
    if (
      workspace &&
      isStarterWorkspace({ project: repo.displayName, workspace: workspace.displayName })
    ) {
      return workspace.id
    }
  }
  return null
}

async function createStarterWorkspace(): Promise<string | null> {
  const store = useAppStore.getState()
  const parentPath = await window.api.repos.getDefaultCreateProjectParent()
  for (let index = 1; index <= STARTER_NAME_TRIES; index++) {
    const name = index === 1 ? 'Home' : `Home ${index}`
    const created = await window.api.repos.create({ parentPath, name, kind: 'folder' })
    if ('error' in created) {
      // A folder holding someone's files is never taken over.
      if (created.errorCode === 'targetNotEmpty') {
        continue
      }
      throw new Error(created.error)
    }
    // Asking for a folder that is already a project answers that project, which is not ours to rename.
    if (store.repos.some((repo) => repo.id === created.repo.id)) {
      continue
    }
    await store.fetchRepos({ runtimeEnvironmentId: null })
    const repo = useAppStore.getState().repos.find((entry) => entry.id === created.repo.id)
    const workspace = repo && (await workspaceOfProject(repo))
    if (!workspace) {
      return null
    }
    await Promise.all([
      store.updateWorktreeMeta(workspace.id, { displayName: STARTER_WORKSPACE_NAME }),
      store.updateRepo(created.repo.id, { repoIcon: { type: 'lucide', name: 'House' } })
    ])
    return workspace.id
  }
  return null
}

let creatingStarter: Promise<string | null> | null = null

/** The workspace a thread with no project starts in, made again when someone removed it. */
export async function starterWorkspaceId(preferredHost?: ExecutionHostId): Promise<string | null> {
  // A project list still loading must not read as a removed starter project.
  await useAppStore.getState().awaitLocalRepoCatalogSettlement()
  const found = await findStarterWorkspace(preferredHost)
  if (found) {
    return found
  }
  creatingStarter ??= createStarterWorkspace().finally(() => {
    creatingStarter = null
  })
  return creatingStarter
}

export async function projectWorkspaceId(repo: Repo): Promise<string | null> {
  return (await workspaceOfProject(repo))?.id ?? null
}
