export type TaskFolderMemberKind = 'git' | 'folder'

export type TaskFolderMemberCheckout = {
  memberId: string
  displayName: string
  kind: TaskFolderMemberKind
  sourcePath: string
  checkoutPath: string
  relativePath: string
  repoId?: string
  branch?: string
  /** Canonical Git administrative directory (`git rev-parse --git-dir`) captured when created; verified before teardown. */
  gitdirPath?: string
  /** Device+inode stamp (`dev:ino`) of the checkout's `.git` marker file captured at creation; only the inode is compared because st_dev changes across reboots/remounts. */
  gitMarkerInode?: string
  /** Proves `gitMarkerInode` was captured at worktree creation rather than inferred during teardown. */
  gitMarkerIdentityOrigin?: 'creation'
  /** True only when Ceruden created `branch` for this companion checkout; undefined/false preserves pre-existing branches on teardown. */
  branchCreatedByCeruden?: boolean
  attachedDynamically?: boolean
}

export type TaskFolderRecord = {
  id: string
  projectId: string
  taskRootPath: string
  branchName: string
  members: TaskFolderMemberCheckout[]
  extraRoots: string[]
  /** Slash-separated relative paths linked from a plain-folder anchor into taskRootPath. */
  linkedRootEntries?: string[]
  createdAt: number
  updatedAt: number
}
