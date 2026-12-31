import { MAX_CERUDEND_MIGRATION_STAGED_CATALOGS } from '../../../shared/cerudend-migration/cerudend-migration-staged-catalog-validation'
import { CERUDEND_CATALOG_COMMIT_DOMAINS } from './catalog-commit/cerudend-catalog-commit-domains'
import { CERUDEND_MIGRATION_MANIFEST_VERSION } from '../../../shared/cerudend-migration/cerudend-migration-manifest-validation'
import type {
  CerudendMigrationCatalogAbortResult,
  CerudendMigrationCatalogReference,
  CerudendMigrationCatalogReferenceAbortResult,
  CerudendMigrationCatalogState,
  CerudendMigrationImportReceipt,
  CerudendMigrationManifest
} from '../../../shared/cerudend-migration/cerudend-migration-manifest'
import type {
  CerudendMigrationSnapshotChunkRequest,
  CerudendMigrationSnapshotChunkResult
} from '../../../shared/cerudend-migration/cerudend-migration-scrollback'
import type {
  CerudendMigrationBlobChunkRequest,
  CerudendMigrationBlobChunkResult,
  CerudendMigrationBlobDescriptor
} from '../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type { RepoLifecycleOperations } from '../loading-store/project-catalog/repo-lifecycle-operations'
import type { StoreRuntimeState } from '../loading-store/store-runtime-state'

import { scheduleSave } from '../loading-store/profile-writing/write-scheduling'
import type { WriteSchedulingOperations } from '../loading-store/profile-writing/write-scheduling'
import {
  applyPreparedCerudendMigrationCatalog,
  assertCerudendMigrationReceiptMatchesManifest,
  assertSameCerudendMigrationManifest,
  prepareCerudendMigrationCatalog,
  type PreparedCerudendMigrationCatalog
} from './catalog-commit/cerudend-catalog-records'
import {
  expireCerudendMigrationStages,
  findCerudendMigrationImportReceipt,
  isLiveCerudendMigrationStage,
  recordCerudendMigrationCommitWriteGeneration,
  recordCerudendMigrationImportReceipt,
  type CerudendMigrationCommitGenerationRuntime
} from './catalog-commit/cerudend-catalog-receipt-ledger'
import {
  abortCerudendMigrationSnapshots,
  assertCerudendMigrationSnapshotsReady,
  commitCerudendMigrationSnapshots,
  inspectCerudendMigrationSnapshotUploads,
  pruneCerudendMigrationSnapshotStaging,
  stageCerudendMigrationSnapshotChunk
} from './terminal-history/cerudend-scrollback-snapshot-transfer'
import {
  abortCerudendMigrationBlobs,
  assertCerudendMigrationBlobSetMatches,
  assertCerudendMigrationBlobsReady,
  commitCerudendMigrationBlobs,
  inspectCerudendMigrationBlobUploads,
  pruneCerudendMigrationBlobStaging,
  stageCerudendMigrationBlobChunk
} from './blob-transfer/cerudend-migration-blob-staging'
import { withStagedAutomationRunHistory } from './catalog-commit/cerudend-staged-automation-run-history'
import { assertCerudendMigrationBlobContentsValid } from './blob-transfer/cerudend-migration-blob-installers'
import {
  abortCerudendMigrationCatalogByReference,
  committedMigrations,
  stagedManifests
} from './catalog-commit/cerudend-catalog-reference-abort'

type CerudendCatalogImportRuntime = CerudendMigrationCommitGenerationRuntime &
  Pick<
    StoreRuntimeState,
    'state' | 'terminalScrollbackSnapshotStorage' | 'cerudendMigrationBlobRoot'
  >

const cerudendCatalogImportContext = Symbol('CerudendCatalogImportPersistence')
type CerudendCatalogImportContext = {
  runtime: CerudendCatalogImportRuntime
  repos: RepoLifecycleOperations
  scheduling: WriteSchedulingOperations
}

// Manifests arrive parsed; the RPC boundary verified the digest over the bytes as sent.

export class CerudendCatalogImportPersistence {
  readonly [cerudendCatalogImportContext]: CerudendCatalogImportContext

  constructor(
    runtime: CerudendCatalogImportRuntime,
    repos: RepoLifecycleOperations,
    scheduling: WriteSchedulingOperations
  ) {
    this[cerudendCatalogImportContext] = { runtime, repos, scheduling }
  }

  stageCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest,
    options: { now?: () => Date } = {}
  ): CerudendMigrationCatalogState {
    const context = this[cerudendCatalogImportContext]
    const now = options.now ?? (() => new Date())
    if (expireCerudendMigrationStages(context.runtime.state, now().getTime())) {
      scheduleSave(context.scheduling, ['cerudendMigrationStagedCatalogs'])
    }
    pruneCerudendMigrationSnapshotStaging(
      stagedManifests(context.runtime.state),
      context.runtime.terminalScrollbackSnapshotStorage
    )
    pruneCerudendMigrationBlobStaging(
      stagedManifests(context.runtime.state),
      committedMigrations(context.runtime.state),
      context.runtime.cerudendMigrationBlobRoot
    )
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    prepareCerudendMigrationCatalog(manifest, context.runtime.state)
    if (current.state === 'staged') {
      return current
    }
    const staged = context.runtime.state.cerudendMigrationStagedCatalogs ?? []
    if (staged.length >= MAX_CERUDEND_MIGRATION_STAGED_CATALOGS) {
      throw new Error('cerudend_migration_staging_capacity_exceeded')
    }
    const stagedAt = now().toISOString()
    context.runtime.state.cerudendMigrationStagedCatalogs = [
      ...staged,
      {
        version: CERUDEND_MIGRATION_MANIFEST_VERSION,
        manifest: structuredClone(manifest),
        stagedAt
      }
    ]
    scheduleSave(context.scheduling, ['cerudendMigrationStagedCatalogs'])
    return stagedCatalogState(manifest, stagedAt, context.runtime)
  }

  stageCerudendMigrationSnapshotChunk(
    request: CerudendMigrationSnapshotChunkRequest
  ): CerudendMigrationSnapshotChunkResult {
    const context = this[cerudendCatalogImportContext]
    return stageCerudendMigrationSnapshotChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      storage: context.runtime.terminalScrollbackSnapshotStorage,
      request
    })
  }

  stageCerudendMigrationBlobChunk(
    request: CerudendMigrationBlobChunkRequest
  ): CerudendMigrationBlobChunkResult {
    const context = this[cerudendCatalogImportContext]
    return stageCerudendMigrationBlobChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      root: context.runtime.cerudendMigrationBlobRoot,
      request
    })
  }

  /** Omitted expectedBlobs preserves older senders' commit behavior. */
  commitStagedCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest,
    options: { now?: () => Date; expectedBlobs?: readonly CerudendMigrationBlobDescriptor[] } = {}
  ): CerudendMigrationCatalogState {
    const context = this[cerudendCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    if (current.state !== 'staged') {
      throw new Error('cerudend_migration_catalog_not_staged')
    }
    const blobRoot = context.runtime.cerudendMigrationBlobRoot
    assertCerudendMigrationSnapshotsReady(
      manifest,
      context.runtime.terminalScrollbackSnapshotStorage
    )
    if (options.expectedBlobs) {
      assertCerudendMigrationBlobSetMatches(manifest, blobRoot, options.expectedBlobs)
    }
    assertCerudendMigrationBlobsReady(manifest, blobRoot)
    assertCerudendMigrationBlobContentsValid(manifest, blobRoot)
    const prepared = prepareCerudendMigrationCatalog(
      withStagedAutomationRunHistory(manifest, blobRoot),
      context.runtime.state
    )
    commitCerudendMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    commitCerudendMigrationBlobs(manifest, blobRoot)
    const receipt = commitPreparedCatalog(context, manifest, prepared, options.now)
    const generationBefore = context.runtime.writeGeneration
    scheduleSave(context.scheduling, CERUDEND_CATALOG_COMMIT_DOMAINS)
    recordCerudendMigrationCommitWriteGeneration(context.runtime, manifest, generationBefore)
    return committedCatalogState(receipt)
  }

  abortStagedCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest
  ): CerudendMigrationCatalogAbortResult {
    const context = this[cerudendCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed' || current.state === 'absent') {
      return { ...current, aborted: false }
    }
    // Staged rows are dormant and unreferenced outside this stage.
    context.runtime.state.cerudendMigrationStagedCatalogs = (
      context.runtime.state.cerudendMigrationStagedCatalogs ?? []
    ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
    abortCerudendMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    abortCerudendMigrationBlobs(manifest, context.runtime.cerudendMigrationBlobRoot)
    scheduleSave(context.scheduling, ['cerudendMigrationStagedCatalogs'])
    return { ...absentCatalogState(manifest), aborted: true }
  }

  /** Use the stored manifest when the source cannot send one. */
  abortStagedCerudendMigrationCatalogByReference(
    reference: CerudendMigrationCatalogReference
  ): CerudendMigrationCatalogReferenceAbortResult {
    return abortCerudendMigrationCatalogByReference(
      this[cerudendCatalogImportContext].runtime.state,
      reference,
      (manifest) => this.abortStagedCerudendMigrationCatalog(manifest)
    )
  }

  getCerudendMigrationCatalogState(
    manifest: CerudendMigrationManifest
  ): CerudendMigrationCatalogState {
    const context = this[cerudendCatalogImportContext]
    return migrationCatalogState(context.runtime, manifest)
  }

  hasStagedCerudendMigrationCatalog(now: number = Date.now()): boolean {
    return (
      this[cerudendCatalogImportContext].runtime.state.cerudendMigrationStagedCatalogs ?? []
    ).some((entry) => isLiveCerudendMigrationStage(entry.stagedAt, now))
  }
}

function commitPreparedCatalog(
  context: CerudendCatalogImportContext,
  manifest: CerudendMigrationManifest,
  prepared: PreparedCerudendMigrationCatalog,
  now?: () => Date
): CerudendMigrationImportReceipt {
  applyPreparedCerudendMigrationCatalog(prepared, context.runtime.state, context.repos)
  const receipt: CerudendMigrationImportReceipt = {
    version: CERUDEND_MIGRATION_MANIFEST_VERSION,
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    source: structuredClone(manifest.source),
    importedAt: (now ?? (() => new Date()))().toISOString(),
    repositoryIds: prepared.repositories.map((repo) => repo.id),
    projectGroupIds: prepared.projectGroups.map((group) => group.id),
    folderWorkspaceIds: prepared.folderWorkspaces.map((workspace) => workspace.id)
  }
  context.runtime.state.cerudendMigrationStagedCatalogs = (
    context.runtime.state.cerudendMigrationStagedCatalogs ?? []
  ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
  recordCerudendMigrationImportReceipt(context.runtime.state, receipt)
  return receipt
}

function migrationCatalogState(
  runtime: CerudendCatalogImportRuntime,
  manifest: CerudendMigrationManifest
): CerudendMigrationCatalogState {
  const { state } = runtime
  const receipt = findCerudendMigrationImportReceipt(state, manifest)
  if (receipt) {
    assertCommittedReceipt(receipt, manifest)
    return committedCatalogState(receipt)
  }
  const staged = state.cerudendMigrationStagedCatalogs?.find(
    (entry) => entry.manifest.migrationId === manifest.migrationId
  )
  if (!staged) {
    return absentCatalogState(manifest)
  }
  assertSameCerudendMigrationManifest(staged.manifest, manifest)
  return stagedCatalogState(manifest, staged.stagedAt, runtime)
}

// A committed receipt stays authoritative even after live rows and snapshots change.
function assertCommittedReceipt(
  receipt: CerudendMigrationImportReceipt,
  manifest: CerudendMigrationManifest
): void {
  if (receipt.manifestSha256 !== manifest.manifestSha256) {
    throw new Error('cerudend_migration_id_reused_with_different_manifest')
  }
  assertCerudendMigrationReceiptMatchesManifest(receipt, manifest)
}

function absentCatalogState(manifest: CerudendMigrationManifest): CerudendMigrationCatalogState {
  return {
    state: 'absent',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256
  }
}

function stagedCatalogState(
  manifest: CerudendMigrationManifest,
  stagedAt: string,
  runtime: CerudendCatalogImportRuntime
): CerudendMigrationCatalogState {
  const snapshotUploads = inspectCerudendMigrationSnapshotUploads(
    manifest,
    runtime.terminalScrollbackSnapshotStorage
  )
  // Omit absent uploads to preserve older hosts' response shape.
  const blobUploads = inspectCerudendMigrationBlobUploads(
    manifest,
    runtime.cerudendMigrationBlobRoot
  )
  return {
    state: 'staged',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    stagedAt,
    ...(snapshotUploads ? { snapshotUploads } : {}),
    ...(blobUploads ? { blobUploads } : {})
  }
}

function committedCatalogState(
  receipt: CerudendMigrationImportReceipt
): CerudendMigrationCatalogState {
  return {
    state: 'committed',
    migrationId: receipt.migrationId,
    manifestSha256: receipt.manifestSha256,
    receipt: structuredClone(receipt)
  }
}
