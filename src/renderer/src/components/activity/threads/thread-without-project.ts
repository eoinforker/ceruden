import { isStarterWorkspace } from '../../../../../shared/folder-workspaces/starter-workspace'

/** A chat kept in the starter workspace belongs to no project, so no list names its folder. */
export function threadHasNoProject(thread: {
  repo: { displayName: string } | null
  worktree: { displayName: string }
}): boolean {
  return isStarterWorkspace({
    project: thread.repo?.displayName,
    workspace: thread.worktree.displayName
  })
}
