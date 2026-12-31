import { getConnectionIdFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { getRuntimeTargetForWorktreeOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getRelativePathInsideRoot } from '@/lib/path'
import { statUserOpenedPath } from '@/lib/files/access/user-opened-local-path'
import { toast } from 'sonner'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type { AppState } from '@/store/types'
import { useAppStore } from '@/store'
import { openDocPreviewSource } from '../workspace-doc/doc-preview-document-actions'

export const BROWSER_FILE_OWNER_FIELDS = [
  'activeWorkspaceExecutionHostId',
  'activeWorktreeId',
  'detectedWorktreesByRepo',
  'floatingWorkspacePath',
  'folderWorkspaces',
  'projectGroups',
  'removedRuntimeEnvironmentIds',
  'repos',
  'runtimeEnvironmentCatalogHydrated',
  'runtimeEnvironments',
  'settings',
  'worktreesByRepo'
] as const satisfies readonly (keyof AppState)[]

type BrowserFileOwnerState = Pick<AppState, (typeof BROWSER_FILE_OWNER_FIELDS)[number]>

/** file:// names this computer’s disk; a remote workspace editor would read the same path on another host. */
export function canOpenBrowserFileInWorkspaceEditor(
  state: BrowserFileOwnerState,
  worktreeId: string
): boolean {
  return (
    getConnectionIdFromState(state, worktreeId) === null &&
    getRuntimeTargetForWorktreeOwner(state, worktreeId)?.kind === 'local'
  )
}

export async function openBrowserFileSource(worktreeId: string, filePath: string): Promise<void> {
  const state = useAppStore.getState()
  if (!canOpenBrowserFileInWorkspaceEditor(state, worktreeId)) {
    return
  }
  const worktreeRoot = state.getKnownWorktreeById(worktreeId)?.path ?? null
  try {
    const stat = await statUserOpenedPath(
      { target: { kind: 'local' }, worktreeId, worktreePath: worktreeRoot },
      filePath
    )
    if (
      stat.isDirectory ||
      !canOpenBrowserFileInWorkspaceEditor(useAppStore.getState(), worktreeId)
    ) {
      return
    }
    openDocPreviewSource({
      filePath,
      relativePath: stat.escapesWorktree
        ? filePath
        : (getRelativePathInsideRoot(filePath, worktreeRoot) ?? filePath),
      worktreeId,
      runtimeEnvironmentId: null,
      externalSshTargetId: null
    })
  } catch (error) {
    toast.error(readIpcErrorDetail(error) ?? String(error))
  }
}
