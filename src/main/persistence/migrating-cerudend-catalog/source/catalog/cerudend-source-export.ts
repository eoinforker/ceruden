// Export copies of relay-hosted SSH state without mutating source rows.
import {
  CERUDEND_MIGRATION_SCROLLBACK_CHUNK_BYTES,
  type CerudendMigrationTerminalScrollbackSnapshot
} from '../../../../../shared/cerudend-migration/cerudend-migration-scrollback'
import type {
  CerudendMigrationCatalogPayload,
  CerudendMigrationDormantStatePayload,
  CerudendMigrationManifest,
  CerudendMigrationManifestSource
} from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { assertCerudendMigrationManifestDigest } from '../../../../cerudend/migration/cerudend-migration-manifest-digest'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import {
  collectCerudendMigrationUntransferredDependencyCensus,
  type CerudendMigrationSourceDependencyCensus
} from '../sessions/cerudend-source-dependency-census'
import {
  collectCerudendMigrationSourceDormantState,
  type CerudendMigrationSourceDormantInspection
} from '../dormancy/cerudend-source-dormant-state'
import { readCerudendMigrationSourceScrollbackChunk } from '../scrollback/cerudend-source-scrollback-state'
import {
  createCerudendMigrationDeltaView,
  type CerudendMigrationDeltaView
} from './cerudend-source-delta-view'
import { syncCerudendMigrationScrollbackRetention } from '../scrollback/cerudend-source-scrollback-retention'
import { createCerudendMigrationLeaveBehindView } from './cerudend-source-leave-behind-view'
import {
  collectCerudendMigrationSourceDrafts,
  type CerudendMigrationSourceDrafts
} from '../worktrees/cerudend-source-draft-rename'

type CerudendSourceExportRuntime = Pick<
  StoreRuntimeState,
  'state' | 'terminalScrollbackSnapshotStorage' | 'retainedScrollbackRefsByMigrationId'
>

const cerudendSourceExportContext = Symbol('CerudendSourceExportPersistence')

export class CerudendSourceExportPersistence {
  readonly [cerudendSourceExportContext]: CerudendSourceExportRuntime

  constructor(runtime: CerudendSourceExportRuntime) {
    this[cerudendSourceExportContext] = runtime
  }

  collectCerudendMigrationSourceDormantState(
    source: CerudendMigrationManifestSource,
    catalog: CerudendMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ): CerudendMigrationDormantStatePayload {
    const runtime = this[cerudendSourceExportContext]
    return collectCerudendMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId
    ).payload
  }

  /** The export plus what it could not carry, for a move that must refuse rather than drop rows. */
  inspectCerudendMigrationSourceDormantState(
    source: CerudendMigrationManifestSource,
    catalog: CerudendMigrationCatalogPayload,
    destinationEnvironmentId?: string,
    daemonHistoryLeaf?: (tabId: string, leafId: string) => boolean
  ): CerudendMigrationSourceDormantInspection {
    const runtime = this[cerudendSourceExportContext]
    return collectCerudendMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId,
      daemonHistoryLeaf
    )
  }

  collectCerudendMigrationSourceDrafts(
    manifest: CerudendMigrationManifest
  ): CerudendMigrationSourceDrafts {
    return collectCerudendMigrationSourceDrafts(this[cerudendSourceExportContext].state, manifest)
  }

  createCerudendMigrationDeltaView(moved: CerudendMigrationManifest): CerudendMigrationDeltaView {
    return createCerudendMigrationDeltaView(this[cerudendSourceExportContext], moved)
  }

  /** Preview "Move anyway" without recording consent. */
  createCerudendMigrationLeaveBehindView(targetId: string): CerudendMigrationDeltaView {
    return createCerudendMigrationLeaveBehindView(this[cerudendSourceExportContext], targetId)
  }

  inspectCerudendMigrationUntransferredDependencies(
    manifest: CerudendMigrationManifest
  ): CerudendMigrationSourceDependencyCensus {
    const runtime = this[cerudendSourceExportContext]
    return collectCerudendMigrationUntransferredDependencyCensus(
      runtime.state,
      manifest,
      runtime.terminalScrollbackSnapshotStorage
    )
  }

  /** Retain unfinished migrations' snapshots even if their tabs close. */
  syncCerudendMigrationScrollbackRetention(pending: readonly CerudendMigrationManifest[]): void {
    syncCerudendMigrationScrollbackRetention(this[cerudendSourceExportContext], pending)
  }

  /** Verify snapshot bytes against the signed manifest so changed buffers cannot be transferred. */
  readCerudendMigrationSourceSnapshotChunk(
    manifest: CerudendMigrationManifest,
    ref: string,
    offset: number
  ): { bytesBase64: string; totalBytes: number; eof: boolean } {
    assertCerudendMigrationManifestDigest(manifest)
    const descriptor: CerudendMigrationTerminalScrollbackSnapshot | undefined =
      manifest.payload.dormantState?.terminalScrollbackSnapshots?.find((entry) => entry.ref === ref)
    if (!descriptor) {
      throw new Error('cerudend_migration_source_snapshot_unknown')
    }
    const runtime = this[cerudendSourceExportContext]
    return readCerudendMigrationSourceScrollbackChunk({
      state: runtime.state,
      descriptor,
      retained: [...runtime.retainedScrollbackRefsByMigrationId.values()].some((refs) =>
        refs.has(ref)
      ),
      offset,
      length: CERUDEND_MIGRATION_SCROLLBACK_CHUNK_BYTES,
      storage: runtime.terminalScrollbackSnapshotStorage
    })
  }
}
