import type { CerudendMigrationManifest } from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type { PersistedState } from '../../../../../shared/ceruden-profiles/persisted-state-types'
import { subtractCerudendSourceWorktreeMetadata } from '../worktrees/cerudend-source-worktree-metadata'
import { subtractCerudendMigrationSourceAutomationState } from '../automations/cerudend-source-automation-subtraction'
import { subtractCerudendMigrationSourceWorkspaceSession } from '../sessions/cerudend-source-workspace-session-subtraction'
import { subtractCerudendMigrationClientState } from '../clients/cerudend-source-client-subtraction'

/** Mutate a delta-view copy only. */
export function subtractCerudendMigrationSourceDormantState(
  state: PersistedState,
  manifest: CerudendMigrationManifest
): void {
  // Include state a downgraded build added even when the manifest had none.
  subtractCerudendSourceWorktreeMetadata(state, manifest)
  subtractCerudendMigrationSourceAutomationState(state, manifest)
  const dormant = manifest.payload.dormantState
  if (!dormant) {
    return
  }
  dormant.worktreeLineage.forEach((entry) => delete state.worktreeLineageById[entry.sourceKey])
  dormant.workspaceLineage.forEach(
    (entry) => delete state.workspaceLineageByChildKey[entry.sourceKey]
  )
  for (const preset of dormant.sparsePresets) {
    const remaining = (state.sparsePresetsByRepo[preset.repoId] ?? []).filter(
      (entry) => entry.id !== preset.id
    )
    if (remaining.length > 0) {
      state.sparsePresetsByRepo[preset.repoId] = remaining
    } else {
      delete state.sparsePresetsByRepo[preset.repoId]
    }
  }
  for (const entry of dormant.retiredWorktreeNames) {
    delete state.retiredWorktreeNamesByRepo?.[entry.repoId]
  }
  subtractCerudendMigrationSourceWorkspaceSession(state, manifest)
  subtractCerudendMigrationClientState(state, manifest)
  // Retain snapshot files: the prior durable profile and rollback evidence can still reference them.
}
