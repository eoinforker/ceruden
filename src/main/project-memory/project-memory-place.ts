// Which project a workspace belongs to, for its memory.
import type { FolderWorkspace } from '../../shared/folder-workspaces/folder-workspace-types'
import { projectGroupIdFromRepoId } from '../../shared/folder-workspaces/folder-workspace-worktree'
import type { ProjectGroup } from '../../shared/project/groups/project-group-types'
import { getProjectIdentityKey } from '../../shared/project/host-setup/project-host-setup-projection'
import type { Repo } from '../../shared/repository/repo-types'
import { parseWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { getRepoIdFromWorktreeId } from '../../shared/worktree/id'

export type ProjectMemoryPlace = { key: string; name: string }

export type ProjectMemoryCatalog = {
  getRepos: () => readonly Repo[]
  getFolderWorkspaces?: () => readonly FolderWorkspace[]
  getProjectGroups?: () => readonly ProjectGroup[]
}

function placeOfRepo(repo: Repo): ProjectMemoryPlace {
  return { key: getProjectIdentityKey(repo), name: repo.displayName }
}

export function projectMemoryPlace(
  store: ProjectMemoryCatalog,
  workspaceId: string
): ProjectMemoryPlace | null {
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type === 'folder') {
    const groupId = store
      .getFolderWorkspaces?.()
      .find((folder) => folder.id === scope.folderWorkspaceId)?.projectGroupId
    return groupPlace(store, groupId)
  }
  const repoId = getRepoIdFromWorktreeId(workspaceId)
  const repo = store.getRepos().find((candidate) => candidate.id === repoId)
  return repo ? placeOfRepo(repo) : groupPlace(store, projectGroupIdFromRepoId(repoId))
}

function groupPlace(
  store: ProjectMemoryCatalog,
  groupId: string | null | undefined
): ProjectMemoryPlace | null {
  const group = store.getProjectGroups?.().find((candidate) => candidate.id === groupId)
  return group ? { key: `group:${group.id}`, name: group.name } : null
}

/** Only a project named by its remote is the same one on another computer. */
export function isSharedProjectKey(key: string): boolean {
  return key.startsWith('github:') || key.startsWith('git:')
}

export function hasProject(store: Pick<ProjectMemoryCatalog, 'getRepos'>, key: string): boolean {
  return store.getRepos().some((repo) => getProjectIdentityKey(repo) === key)
}
