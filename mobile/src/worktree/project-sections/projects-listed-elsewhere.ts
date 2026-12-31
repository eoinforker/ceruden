import { getRepoExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import { projectGroupIdFromRepoId } from '../../../../src/shared/folder-workspaces/folder-workspace-worktree'
import type { ProjectSectionCatalog } from '../workspace-list/workspace-list-sections'
import type { SectionRepo, Worktree } from '../workspace-list/workspace-list-types'

/** Drops catalog projects and groups whose rows only another section (Bots) lists, so one with rows
 *  is never drawn as an empty placeholder. */
export function withoutProjectsListedElsewhere(
  catalog: ProjectSectionCatalog,
  shown: readonly Worktree[],
  allHostRows: readonly Worktree[] | undefined
): ProjectSectionCatalog {
  const shownRepoIds = new Set(shown.map((w) => w.repoId))
  const elsewhere = new Set(
    (allHostRows ?? []).map((w) => w.repoId).filter((repoId) => !shownRepoIds.has(repoId))
  )
  if (elsewhere.size === 0) {
    return catalog
  }
  const repos = catalog.repos.filter((repo) => !elsewhere.has(repo.id))
  const emptied = new Set([...elsewhere].map(projectGroupIdFromRepoId))
  const holding = new Set([
    ...repos.map((repo) => repo.projectGroupId),
    ...catalog.projectGroups.map((group) => group.parentGroupId)
  ])
  return {
    ...catalog,
    repos,
    projectGroups: catalog.projectGroups.filter(({ id }) => !emptied.has(id) || holding.has(id))
  }
}

/** An unlisted server's rows list under the phone's own pairing, so its repo may join a project
 *  section that a shown row or a listed host's empty section opens, but never opens one itself. The
 *  catalog stays whole, so a shared project keeps its order and header copy. */
export function withoutUnlistedHostPlaceholders(
  placeholders: readonly SectionRepo[],
  shownRows: readonly Worktree[],
  shownRepoIdOf: (row: Worktree) => string,
  unlistedHostIds: readonly string[] | undefined,
  projectKeyOf: (repoId: string) => string
): readonly SectionRepo[] {
  const unlisted = new Set(unlistedHostIds)
  if (unlisted.size === 0) {
    return placeholders
  }
  const isUnlisted = (repo: SectionRepo) => unlisted.has(getRepoExecutionHostId(repo))
  const openKeys = new Set(shownRows.map((row) => projectKeyOf(shownRepoIdOf(row))))
  for (const repo of placeholders) {
    if (!isUnlisted(repo)) {
      openKeys.add(projectKeyOf(repo.id))
    }
  }
  return placeholders.filter((repo) => !isUnlisted(repo) || openKeys.has(projectKeyOf(repo.id)))
}
