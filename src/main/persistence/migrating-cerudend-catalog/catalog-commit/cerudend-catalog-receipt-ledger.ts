// Commit receipts remain authoritative indefinitely; abandoned stages expire.
import { MAX_CERUDEND_MIGRATION_IMPORT_RECEIPTS } from '../../../../shared/cerudend-migration/cerudend-migration-manifest-validation'
import type {
  CerudendMigrationImportReceipt,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { MAX_CERUDEND_MIGRATION_EVICTED_RECEIPTS } from '../../../../shared/cerudend-migration/cerudend-migration-evicted-receipts'
import type { PersistedState } from '../../../../shared/ceruden-profiles/persisted-state-types'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  cerudendMigrationStagingKey,
  type CerudendMigrationRequestIdentity
} from '../blob-transfer/cerudend-migration-staged-file'

// Allow a week for clients that went offline mid-move.
export const CERUDEND_MIGRATION_STAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function findCerudendMigrationImportReceipt(
  state: PersistedState,
  manifest: CerudendMigrationManifest
): CerudendMigrationImportReceipt | undefined {
  const receipt = state.cerudendMigrationImportReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  if (receipt) {
    return receipt
  }
  const evicted = state.cerudendMigrationEvictedReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  // Rebuild the remaining receipt fields from the manifest.
  return evicted
    ? {
        version: manifest.version,
        migrationId: evicted.migrationId,
        manifestSha256: evicted.manifestSha256,
        source: structuredClone(manifest.source),
        importedAt: evicted.importedAt,
        repositoryIds: manifest.payload.repositories.map((repo) => repo.id),
        projectGroupIds: manifest.payload.projectGroups.map((group) => group.id),
        folderWorkspaceIds: manifest.payload.folderWorkspaces.map((workspace) => workspace.id)
      }
    : undefined
}

/** Compact evicted receipts without losing proof of commit. */
export function recordCerudendMigrationImportReceipt(
  state: PersistedState,
  receipt: CerudendMigrationImportReceipt
): void {
  const receipts = [...(state.cerudendMigrationImportReceipts ?? []), receipt]
  const overflow = receipts.length - MAX_CERUDEND_MIGRATION_IMPORT_RECEIPTS
  if (overflow > 0) {
    state.cerudendMigrationEvictedReceipts = [
      ...(state.cerudendMigrationEvictedReceipts ?? []),
      ...receipts.slice(0, overflow).map(({ migrationId, manifestSha256, importedAt }) => ({
        migrationId,
        manifestSha256,
        importedAt
      }))
    ].slice(-MAX_CERUDEND_MIGRATION_EVICTED_RECEIPTS)
  }
  state.cerudendMigrationImportReceipts = receipts.slice(-MAX_CERUDEND_MIGRATION_IMPORT_RECEIPTS)
}

export function isLiveCerudendMigrationStage(stagedAt: string, now: number): boolean {
  return now - Date.parse(stagedAt) < CERUDEND_MIGRATION_STAGE_TTL_MS
}

export function expireCerudendMigrationStages(state: PersistedState, now: number): boolean {
  const staged = state.cerudendMigrationStagedCatalogs ?? []
  const live = staged.filter((entry) => isLiveCerudendMigrationStage(entry.stagedAt, now))
  if (live.length === staged.length) {
    return false
  }
  state.cerudendMigrationStagedCatalogs = live
  return true
}

export type CerudendMigrationCommitGenerationRuntime = Pick<
  StoreRuntimeState,
  'writeGeneration' | 'lastDurableWriteGeneration' | 'cerudendMigrationCommitWriteGenerations'
>

/** Call right after the commit's `scheduleSave`; `generationBefore` is read just before it. */
export function recordCerudendMigrationCommitWriteGeneration(
  runtime: CerudendMigrationCommitGenerationRuntime,
  migration: CerudendMigrationRequestIdentity,
  generationBefore: number
): void {
  // Suppressed saves never advance generation; only a disk-loaded receipt can prove durability.
  runtime.cerudendMigrationCommitWriteGenerations.set(
    cerudendMigrationStagingKey(migration),
    runtime.writeGeneration > generationBefore ? runtime.writeGeneration : Number.POSITIVE_INFINITY
  )
}

/** Require disk durability before consuming blobs a restart might need to retry. */
export function isCerudendMigrationCommitDurable(
  runtime: CerudendMigrationCommitGenerationRuntime,
  migration: CerudendMigrationRequestIdentity
): boolean {
  const key = cerudendMigrationStagingKey(migration)
  const required = runtime.cerudendMigrationCommitWriteGenerations.get(key)
  if (required === undefined) {
    return true
  }
  if (runtime.lastDurableWriteGeneration < required) {
    return false
  }
  runtime.cerudendMigrationCommitWriteGenerations.delete(key)
  return true
}
