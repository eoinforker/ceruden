/** Keep source authority until durable destination commit. Verify the fenced export before stage/commit; resolve lost replies by catalog reads and persist journal transitions before returning. Never release a committed destination. */
import type {
  CerudendMigrationCatalogAbortResult,
  CerudendMigrationCatalogReference,
  CerudendMigrationCatalogReferenceAbortResult,
  CerudendMigrationCatalogState,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type {
  CerudendMigrationSnapshotChunkRequest,
  CerudendMigrationSnapshotChunkResult
} from '../../../../shared/cerudend-migration/cerudend-migration-scrollback'
import type {
  CerudendMigrationBlobChunkRequest,
  CerudendMigrationBlobChunkResult
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type {
  CerudendMigrationSourceCutover,
  CerudendMigrationSourceCutoverPhase
} from '../../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import { resolveDurableCerudendCatalogMutation } from './cerudend-catalog-durable-mutation'
import { CERUDEND_MIGRATION_DESTINATION_UNSUPPORTED } from '../catalog/cerudend-migration-request'
import { cerudendMigrationRequestFits } from '../catalog/cerudend-migration-request-budget'
import { computeCerudendMigrationManifestSha256 } from '../../../cerudend/migration/cerudend-migration-manifest-digest'
import {
  listCerudendMigrationSourceCutovers,
  writeCerudendMigrationSourceCutover
} from '../../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import type { CerudendMigrationSourceCutoverPort } from './cerudend-migration-source'
import {
  transferCerudendMigrationSnapshots,
  type CerudendMigrationSnapshotSource
} from '../transfers/cerudend-migration-snapshot-coordinator'
import {
  exportedCerudendMigrationBlobSource,
  transferCerudendMigrationBlobs
} from '../transfers/cerudend-migration-blob-coordinator'
import type { CerudendMigrationExportedBlob } from '../../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import type { CerudendMigrationPreflightStore } from '../../../ssh/targets/ssh-target-cerudend-preflight'
import { sshRelayMigrationCutoverPort } from '../../../ssh/migration-source/cerudend-migration-ssh-relay-source'
import type { SshTargetCerudendClaims } from '../../../ssh/targets/ssh-target-cerudend-claims'

export type CerudendMigrationDestinationCatalog = {
  readState: (manifest: CerudendMigrationManifest) => Promise<CerudendMigrationCatalogState>
  stage: (manifest: CerudendMigrationManifest) => Promise<CerudendMigrationCatalogState>
  commit: (manifest: CerudendMigrationManifest) => Promise<CerudendMigrationCatalogState>
  abort: (manifest: CerudendMigrationManifest) => Promise<CerudendMigrationCatalogAbortResult>
  /** Use identity-only abort when the journal's full manifest cannot fit a request. */
  abortByReference: (
    manifest: CerudendMigrationCatalogReference
  ) => Promise<CerudendMigrationCatalogReferenceAbortResult>
  stageChunk: (
    request: CerudendMigrationSnapshotChunkRequest
  ) => Promise<CerudendMigrationSnapshotChunkResult>
  /** Read fresh before blobs are sent: each blob kind needs its own capability. */
  readCapabilities: () => Promise<readonly string[]>
  stageBlobChunk: (
    request: CerudendMigrationBlobChunkRequest
  ) => Promise<CerudendMigrationBlobChunkResult>
}

export type CerudendMigrationCutoverContext = {
  userDataPath: string
  store: CerudendMigrationPreflightStore & CerudendMigrationSnapshotSource
  claims: SshTargetCerudendClaims
  destination: CerudendMigrationDestinationCatalog
  /** Rebuild copied stores for each check so concurrent edits remain visible. */
  freshSource?: () => CerudendMigrationPreflightStore
  /** The fenced source; defaults to the relay-era SSH target the journal names. */
  source?: CerudendMigrationSourceCutoverPort
  now?: () => Date
}

function cutoverSource(
  context: CerudendMigrationCutoverContext
): CerudendMigrationSourceCutoverPort {
  return context.source ?? sshRelayMigrationCutoverPort(context)
}

export async function stageCerudendMigrationDestination(
  context: CerudendMigrationCutoverContext,
  migrationId: string
): Promise<CerudendMigrationSourceCutover> {
  let cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return cutover
  }
  const blobs = assertSourceUnchanged(context, cutover)
  const { destination } = context
  const read = await destination.readState(cutover.manifest)
  const state =
    read.state === 'committed'
      ? await confirmDurableCommit(destination, cutover.manifest)
      : await resolveDurableCerudendCatalogMutation(
          () => destination.stage(cutover.manifest),
          () => destination.readState(cutover.manifest),
          (observed) => observed.state !== 'absent'
        )
  cutover = recordObservedState(context, cutover, state)
  if (state.state === 'staged') {
    await transferCerudendMigrationSnapshots({
      source: context.store,
      manifest: cutover.manifest,
      state,
      destination: { readState: destination.readState, stageChunk: destination.stageChunk }
    })
    await transferCerudendMigrationBlobs({
      source: exportedCerudendMigrationBlobSource(blobs),
      manifest: cutover.manifest,
      blobs: blobs.map((blob) => blob.descriptor),
      destination: {
        readCapabilities: destination.readCapabilities,
        readState: destination.readState,
        stageChunk: destination.stageBlobChunk
      }
    })
  }
  return cutover
}

export async function commitCerudendMigrationDestination(
  context: CerudendMigrationCutoverContext,
  migrationId: string
): Promise<CerudendMigrationSourceCutover> {
  const staged = await stageCerudendMigrationDestination(context, migrationId)
  if (staged.phase !== 'destination-staged') {
    return staged
  }
  assertSourceUnchanged(context, staged)
  const { destination } = context
  // A lost commit reply may hide success; catalog read decides the next step.
  const state = await resolveDurableCerudendCatalogMutation(
    () => destination.commit(staged.manifest),
    () => destination.readState(staged.manifest),
    (observed) => observed.state === 'committed'
  )
  if (state.state !== 'committed') {
    throw new Error(`cerudend_migration_commit_not_committed:${state.state}`)
  }
  return recordObservedState(context, staged, state)
}

export type CerudendMigrationAbortResult =
  | { outcome: 'released'; evidence: 'catalog-absent' | 'destination-unsupported' }
  | { outcome: 'refused'; code: string; reason: string }

/** Release only on proven destination absence; default drops journal/fence, while delta moves retain the fence. */
export async function abortCerudendMigrationCutover(
  context: CerudendMigrationCutoverContext,
  migrationId: string,
  release: (cutover: CerudendMigrationSourceCutover) => Promise<void> = (cutover) =>
    cutoverSource(context).releaseFence(cutover)
): Promise<CerudendMigrationAbortResult> {
  const cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return committedRefusal()
  }
  const { destination } = context
  // Older journals can hold oversized manifests, and rolled-back builds drop unknown fields from newer manifests;
  // identity-only abort must still release them.
  if (
    !cerudendMigrationRequestFits({ manifest: cutover.manifest }) ||
    !manifestDigestMatches(cutover.manifest)
  ) {
    const aborted = await destination.abortByReference(cutover.manifest)
    if (aborted.state === 'committed') {
      return committedRefusal()
    }
    await release(cutover)
    return { outcome: 'released', evidence: 'catalog-absent' }
  }
  let state: CerudendMigrationCatalogState
  try {
    state = await destination.readState(cutover.manifest)
  } catch (error) {
    // Unsupported proves absence only before any stage could have landed.
    if (isDestinationUnsupported(error) && cutover.phase === 'source-fenced') {
      await release(cutover)
      return { outcome: 'released', evidence: 'destination-unsupported' }
    }
    throw error
  }
  if (state.state !== 'committed') {
    state = await abortWithRecovery(destination, cutover.manifest)
  }
  if (state.state === 'committed') {
    recordObservedState(context, cutover, await confirmDurableCommit(destination, cutover.manifest))
    return committedRefusal()
  }
  if (state.state !== 'absent') {
    throw new Error(`cerudend_migration_abort_not_absent:${state.state}`)
  }
  await release(cutover)
  return { outcome: 'released', evidence: 'catalog-absent' }
}

/** Committed reads may be unflushed memory; require the idempotent commit acknowledgement to prove durability. */
export async function confirmDurableCommit(
  destination: CerudendMigrationDestinationCatalog,
  manifest: CerudendMigrationManifest
): Promise<CerudendMigrationCatalogState> {
  const state = await destination.commit(manifest)
  if (state.state !== 'committed') {
    throw new Error(`cerudend_migration_commit_not_committed:${state.state}`)
  }
  return state
}

function assertSourceUnchanged(
  context: CerudendMigrationCutoverContext,
  cutover: CerudendMigrationSourceCutover
): CerudendMigrationExportedBlob[] {
  return cutoverSource(context).verifyFence(cutover)
}

/** Persist observed state before returning. */
function recordObservedState(
  context: CerudendMigrationCutoverContext,
  cutover: CerudendMigrationSourceCutover,
  state: CerudendMigrationCatalogState
): CerudendMigrationSourceCutover {
  if (state.state === 'absent') {
    throw new Error('cerudend_migration_destination_catalog_absent')
  }
  if (
    state.migrationId !== cutover.migrationId ||
    state.manifestSha256 !== cutover.manifestSha256
  ) {
    throw new Error('cerudend_migration_destination_state_mismatch')
  }
  if (
    state.state === 'committed' &&
    (state.receipt.migrationId !== cutover.migrationId ||
      state.receipt.manifestSha256 !== cutover.manifestSha256)
  ) {
    throw new Error('cerudend_migration_destination_receipt_mismatch')
  }
  const phase: CerudendMigrationSourceCutoverPhase =
    state.state === 'committed' ? 'destination-committed' : 'destination-staged'
  if (phase === cutover.phase) {
    return cutover
  }
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    // Never regress a proven commit.
    return cutover
  }
  const next: CerudendMigrationSourceCutover = {
    ...cutover,
    phase,
    updatedAt: (context.now ?? (() => new Date()))().toISOString()
  }
  writeCerudendMigrationSourceCutover(context.userDataPath, next)
  return next
}

/** Aborts staging; a failed abort is decided by a re-read, never assumed. */
export async function abortWithRecovery(
  destination: CerudendMigrationDestinationCatalog,
  manifest: CerudendMigrationManifest
): Promise<CerudendMigrationCatalogState> {
  try {
    return await destination.abort(manifest)
  } catch (abortError) {
    try {
      const observed = await destination.readState(manifest)
      if (observed.state === 'committed') {
        return observed
      }
      if (observed.state === 'absent') {
        // Absent reads may predate flush; repeat abort to prove durable absence.
        return await destination.abort(manifest)
      }
    } catch {
      // Keep the original failure and fence while abort remains unverifiable.
    }
    throw abortError
  }
}

function requireCutover(userDataPath: string, migrationId: string): CerudendMigrationSourceCutover {
  const cutover = listCerudendMigrationSourceCutovers(userDataPath).find(
    (entry) => entry.migrationId === migrationId
  )
  if (!cutover) {
    throw new Error('cerudend_migration_source_cutover_not_found')
  }
  return cutover
}

function committedRefusal(): CerudendMigrationAbortResult {
  return {
    outcome: 'refused',
    code: 'cerudend_migration_committed_source_cannot_be_released',
    reason: 'This host’s Ceruden server already holds this migration; it can only move forward.'
  }
}

function manifestDigestMatches(manifest: CerudendMigrationManifest): boolean {
  const { manifestSha256, ...unsigned } = manifest
  return computeCerudendMigrationManifestSha256(unsigned) === manifestSha256
}

function isDestinationUnsupported(error: unknown): boolean {
  return error instanceof Error && error.message === CERUDEND_MIGRATION_DESTINATION_UNSUPPORTED
}
