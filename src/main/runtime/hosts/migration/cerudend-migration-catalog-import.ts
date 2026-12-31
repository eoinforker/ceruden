import type {
  CerudendMigrationCatalogAbortResult,
  CerudendMigrationCatalogReference,
  CerudendMigrationCatalogReferenceAbortResult,
  CerudendMigrationCatalogState,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type { CerudendMigrationBlobDescriptor } from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type { Store } from '../../../persistence/loading-store/store'

/** A moved history waits while a shell runs in its worktree: that shell would overwrite it. */
type WorktreeHasLiveShells = (worktreeId: string) => boolean

type CerudendMigrationCatalogFlushStore = Partial<Pick<Store, 'flushPendingOrThrowAsync'>>
type CerudendMigrationCatalogStageStore = CerudendMigrationCatalogFlushStore &
  Partial<Pick<Store, 'stageCerudendMigrationCatalog'>>
type CerudendMigrationCatalogCommitStore = CerudendMigrationCatalogFlushStore &
  Partial<
    Pick<Store, 'commitStagedCerudendMigrationCatalog' | 'installCerudendMigrationReceivedBlobs'>
  >
type CerudendMigrationCatalogAbortStore = CerudendMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedCerudendMigrationCatalog'>>
type CerudendMigrationCatalogAbortByReferenceStore = CerudendMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedCerudendMigrationCatalogByReference'>>

export async function stageCerudendMigrationCatalogDurably(args: {
  store: CerudendMigrationCatalogStageStore
  manifest: CerudendMigrationManifest
  signal?: AbortSignal
}): Promise<CerudendMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.stageCerudendMigrationCatalog!(args.manifest)
  await flushMigrationState(args.store, args.signal)
  return result
}

export async function commitStagedCerudendMigrationCatalogDurably(args: {
  store: CerudendMigrationCatalogCommitStore
  manifest: CerudendMigrationManifest
  signal?: AbortSignal
  expectedBlobs?: readonly CerudendMigrationBlobDescriptor[]
  onDurableCommit: () => void
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): Promise<CerudendMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.commitStagedCerudendMigrationCatalog!(
    args.manifest,
    args.expectedBlobs ? { expectedBlobs: args.expectedBlobs } : {}
  )
  await flushMigrationState(args.store, args.signal)
  args.onDurableCommit()
  installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  return result
}

/** After the durable commit, on its retries and state queries; the store load retries too. */
function installReceivedBlobs(
  store: Partial<Pick<Store, 'installCerudendMigrationReceivedBlobs'>>,
  manifest: CerudendMigrationManifest,
  worktreeHasLiveShells: WorktreeHasLiveShells | undefined
): void {
  try {
    store.installCerudendMigrationReceivedBlobs?.(manifest, { worktreeHasLiveShells })
  } catch (error) {
    // The catalog is committed; a failed install keeps its blob for the next retry.
    console.error('[cerudend-migration] installing received blobs failed:', error)
  }
}

export async function abortStagedCerudendMigrationCatalogDurably(args: {
  store: CerudendMigrationCatalogAbortStore
  manifest: CerudendMigrationManifest
  signal?: AbortSignal
}): Promise<CerudendMigrationCatalogAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedCerudendMigrationCatalog!(args.manifest)
  // An already-absent retry may follow an in-memory abort whose flush failed.
  if (result.state === 'absent') {
    await flushMigrationState(args.store, args.signal)
    return { ...result, durableAbsent: true }
  }
  return result
}

export async function abortStagedCerudendMigrationCatalogByReferenceDurably(args: {
  store: CerudendMigrationCatalogAbortByReferenceStore
  reference: CerudendMigrationCatalogReference
  signal?: AbortSignal
}): Promise<CerudendMigrationCatalogReferenceAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedCerudendMigrationCatalogByReference!(args.reference)
  await flushMigrationState(args.store, args.signal)
  // Either answer is flushed first, so a source that cannot re-send the manifest may act on it.
  return result.state === 'absent'
    ? { ...result, durableAbsent: true }
    : { ...result, durableCommitted: true }
}

export function getCerudendMigrationCatalogState(args: {
  store: Partial<
    Pick<Store, 'getCerudendMigrationCatalogState' | 'installCerudendMigrationReceivedBlobs'>
  >
  manifest: CerudendMigrationManifest
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): CerudendMigrationCatalogState {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.getCerudendMigrationCatalogState!(args.manifest)
  if (result.state === 'committed') {
    installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  }
  return result
}

function flushMigrationState(
  store: CerudendMigrationCatalogFlushStore,
  signal?: AbortSignal
): Promise<void> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  return store.flushPendingOrThrowAsync!({
    signal,
    drainToStableGeneration: false
  })
}
