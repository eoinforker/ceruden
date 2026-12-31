import { isFolderRepo } from '../../../../../../../../shared/repository/repo-kind'
import type { CerudenRuntimeService } from '../../../../../../ceruden-runtime'
import { OrchestrationError } from '../../../../../../orchestration/orchestration-error'

export async function assertOrchestrationWorktreeCreationSupported(args: {
  runtime: CerudenRuntimeService
  repoSelector: string
  existingPlacement: string
}): Promise<void> {
  if (!isFolderRepo(await args.runtime.showRepo(args.repoSelector))) {
    return
  }
  throw new OrchestrationError(
    'invalid_argument',
    `Folder projects cannot create orchestration worktrees; use ${args.existingPlacement}.`
  )
}

/** The existing workspace a worker reuses, or none once a new worktree's repo can host one. */
export async function resolveExistingWorkerWorkspace(
  runtime: CerudenRuntimeService,
  creationTarget: { repoSelector: string } | undefined,
  existingWorktree: string
): Promise<Awaited<ReturnType<CerudenRuntimeService['showManagedTerminalWorkspace']>> | undefined> {
  if (!creationTarget) {
    return runtime.showManagedTerminalWorkspace(existingWorktree)
  }
  await assertOrchestrationWorktreeCreationSupported({
    runtime,
    repoSelector: creationTarget.repoSelector,
    existingPlacement: 'current or an exact existing folder workspace'
  })
  return undefined
}
