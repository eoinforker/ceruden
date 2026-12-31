import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../src/shared/execution-host/execution-host'
import { isStarterWorkspace } from '../../../src/shared/folder-workspaces/starter-workspace'
import { routeExecutionHostOf } from '../worktree/row-presentation/host-list-highlight'
import type { Worktree } from '../worktree/workspace-list/workspace-list-types'

/** A project a thread can start in, and its workspace there: the main checkout, else the latest used. */
export type NewThreadPlace = Readonly<{
  key: string
  hostId: string
  /** The server the thread runs on, or the computer itself. */
  exec: ExecutionHostId
  /** The host the project's look is listed under, SSH included. */
  owner: ExecutionHostId
  repoId: string
  worktreeId: string
  project: string
  workspace: string
  branch: string
}>

/** Every listed project once, latest activity first. */
export function newThreadPlaces(
  computers: readonly { hostId: string; rows: readonly Worktree[] }[]
): NewThreadPlace[] {
  const projects = new Map<string, { row: Worktree; hostId: string; at: number }>()
  for (const { hostId, rows } of computers) {
    for (const row of rows) {
      if (row.isArchived || row.removing || row.botHome) {
        continue
      }
      const own = row.workspaceKind === 'folder-workspace' ? row.worktreeId : row.repoId
      const key = [hostId, row.hostId ?? LOCAL_EXECUTION_HOST_ID, own].join('\n')
      const at = row.lastActivityAt ?? 0
      const held = projects.get(key)
      if (!held) {
        projects.set(key, { row, hostId, at })
        continue
      }
      const better = row.isMainWorktree || (!held.row.isMainWorktree && at > held.at)
      projects.set(key, { row: better ? row : held.row, hostId, at: Math.max(at, held.at) })
    }
  }
  return [...projects]
    .sort(([, a], [, b]) => b.at - a.at)
    .map(([key, { row, hostId }]) => ({
      key,
      hostId,
      exec: routeExecutionHostOf(row.hostId) ?? LOCAL_EXECUTION_HOST_ID,
      owner: row.hostId ?? LOCAL_EXECUTION_HOST_ID,
      repoId: row.repoId,
      worktreeId: row.worktreeId,
      project: row.repo || row.displayName,
      workspace: row.displayName || row.repo,
      branch: row.branch.replace(/^refs\/heads\//, '')
    }))
}

/** The starter workspace, where a thread with no project goes. */
export function isStarterPlace(place: NewThreadPlace): boolean {
  return isStarterWorkspace(place)
}
