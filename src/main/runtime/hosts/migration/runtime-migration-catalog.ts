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
  CerudendMigrationBlobChunkResult,
  CerudendMigrationBlobDescriptor
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import {
  abortStagedCerudendMigrationCatalogByReferenceDurably,
  abortStagedCerudendMigrationCatalogDurably,
  commitStagedCerudendMigrationCatalogDurably,
  getCerudendMigrationCatalogState,
  stageCerudendMigrationCatalogDurably
} from './cerudend-migration-catalog-import'
import { CerudenRuntimeWithTerminalTurnStops } from '../../terminal/stop/terminal-turn-stop-request'
import type { RuntimeStore } from '../../construction/runtime-store-contract'

type MigrationStoreKey =
  | 'stageCerudendMigrationCatalog'
  | 'commitStagedCerudendMigrationCatalog'
  | 'stageCerudendMigrationSnapshotChunk'
  | 'stageCerudendMigrationBlobChunk'
  | 'abortStagedCerudendMigrationCatalog'
  | 'abortStagedCerudendMigrationCatalogByReference'
  | 'getCerudendMigrationCatalogState'
  | 'flushPendingOrThrowAsync'

export abstract class CerudenRuntimeWithMigrationCatalog extends CerudenRuntimeWithTerminalTurnStops {
  async stageCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<CerudendMigrationCatalogState> {
    return stageCerudendMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'stageCerudendMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal
    })
  }

  async commitStagedCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest,
    options: {
      signal?: AbortSignal
      expectedBlobs?: readonly CerudendMigrationBlobDescriptor[]
    } = {}
  ): Promise<CerudendMigrationCatalogState> {
    return commitStagedCerudendMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'commitStagedCerudendMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal,
      expectedBlobs: options.expectedBlobs,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells,
      onDurableCommit: () => {
        this.invalidateResolvedWorktreeCache()
        this.notifyReposChanged()
      }
    })
  }

  stageCerudendMigrationSnapshotChunk(
    request: CerudendMigrationSnapshotChunkRequest
  ): CerudendMigrationSnapshotChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageCerudendMigrationSnapshotChunk')
      .stageCerudendMigrationSnapshotChunk!(request)
  }

  stageCerudendMigrationBlobChunk(
    request: CerudendMigrationBlobChunkRequest
  ): CerudendMigrationBlobChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageCerudendMigrationBlobChunk')
      .stageCerudendMigrationBlobChunk!(request)
  }

  async abortStagedCerudendMigrationCatalog(
    manifest: CerudendMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<CerudendMigrationCatalogAbortResult> {
    return abortStagedCerudendMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'abortStagedCerudendMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal
    })
  }

  async abortStagedCerudendMigrationCatalogByReference(
    reference: CerudendMigrationCatalogReference,
    options: { signal?: AbortSignal } = {}
  ): Promise<CerudendMigrationCatalogReferenceAbortResult> {
    return abortStagedCerudendMigrationCatalogByReferenceDurably({
      store: this.requireMigrationStore(
        'abortStagedCerudendMigrationCatalogByReference',
        'flushPendingOrThrowAsync'
      ),
      reference,
      signal: options.signal
    })
  }

  getCerudendMigrationCatalogState(
    manifest: CerudendMigrationManifest
  ): CerudendMigrationCatalogState {
    return getCerudendMigrationCatalogState({
      store: this.requireMigrationStore('getCerudendMigrationCatalogState'),
      manifest,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  /** Install deferred migrated history after host-shell discovery; unanswered inventory retries on the next catalog query. */
  async installPendingCerudendMigrationShellHistory(): Promise<void> {
    const store = this.store
    // Every daemon start calls this; no pending blobs must cost no inventory.
    if (
      !store?.installPendingCerudendMigrationReceivedBlobs ||
      !store.hasPendingCerudendMigrationShellHistory?.()
    ) {
      return
    }
    // Inventory first to find restart-surviving shells; real worktrees preserve their restored orchestration receipts.
    if (
      this.ptyController?.listProcesses &&
      !(await this.refreshPtyWorktreeRecordsWithControllerInventory([
        ...(await this.getResolvedWorktreeMap()).values()
      ]))
    ) {
      console.warn(
        '[cerudend-migration] shell history waits: the terminal inventory did not answer'
      )
      return
    }
    store.installPendingCerudendMigrationReceivedBlobs({
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  override onPtyExit(
    ...args: Parameters<CerudenRuntimeWithTerminalTurnStops['onPtyExit']>
  ): ReturnType<CerudenRuntimeWithTerminalTurnStops['onPtyExit']> {
    const worktreeId = this.ptysById.get(args[0])?.worktreeId
    const result = super.onPtyExit(...args)
    if (worktreeId) {
      try {
        this.store?.installDeferredCerudendMigrationShellHistory?.(worktreeId, {
          worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
        })
      } catch (error) {
        console.error('[cerudend-migration] installing deferred shell history failed:', error)
      }
    }
    return result
  }

  // Migrated history belongs here; same-id SSH twins never write it.
  private readonly migrationWorktreeHasLiveShells = (worktreeId: string): boolean =>
    this.getLivePtyIdsForWorktree(worktreeId, 'every', undefined, { resolvedConnectionId: null })
      .size > 0

  // Check the captured Store, not a potentially different virtual return.
  private requireMigrationStore(...methods: MigrationStoreKey[]): RuntimeStore {
    const store = this.store
    if (!store || methods.some((method) => typeof store[method] !== 'function')) {
      throw new Error('runtime_unavailable')
    }
    return this.requireStore()
  }
}
