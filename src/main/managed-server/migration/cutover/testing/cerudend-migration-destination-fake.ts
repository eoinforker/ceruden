import { vi, type Mock } from 'vitest'
import type {
  CerudendMigrationCatalogState,
  CerudendMigrationManifest
} from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { parseCerudendMigrationManifest } from '../../../../../shared/cerudend-migration/cerudend-migration-manifest-validation'
import { advertisedCerudendMigrationDestinationCapabilities } from '../../../../cerudend/migration/cerudend-migration-destination-capabilities'
import { assertCerudendMigrationManifestDigest } from '../../../../cerudend/migration/cerudend-migration-manifest-digest'
import type { Store } from '../../../../persistence/loading-store/store'
import type { CerudendMigrationDestinationCatalog } from '../cerudend-migration-cutover-coordinator'

type Catalog = CerudendMigrationDestinationCatalog

export type FakeCerudendMigrationDestination = { commits: number } & {
  [Method in keyof Catalog]: Mock<Catalog[Method]>
}

/** Model idempotent stage and receipt-keyed commit with separate catalog state for each migration, including later deltas. */
export function fakeCerudendMigrationDestination(): FakeCerudendMigrationDestination {
  const states = new Map<string, 'absent' | 'staged' | 'committed'>()
  const stateOf = (manifest: Pick<CerudendMigrationManifest, 'migrationId'>) =>
    states.get(manifest.migrationId) ?? 'absent'
  const view = (manifest: CerudendMigrationManifest): CerudendMigrationCatalogState => {
    const state = stateOf(manifest)
    const base = { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 }
    if (state === 'committed') {
      return {
        ...base,
        state,
        receipt: {
          version: 1,
          migrationId: manifest.migrationId,
          manifestSha256: manifest.manifestSha256,
          source: manifest.source,
          importedAt: '2026-10-01T00:00:00.000Z',
          repositoryIds: [],
          projectGroupIds: [],
          folderWorkspaceIds: []
        }
      }
    }
    return state === 'staged'
      ? { ...base, state, stagedAt: '2026-10-01T00:00:00.000Z', snapshotUploads: [] }
      : { ...base, state }
  }
  const destination: FakeCerudendMigrationDestination = {
    commits: 0,
    readState: vi.fn<Catalog['readState']>(async (manifest: CerudendMigrationManifest) =>
      view(manifest)
    ),
    stage: vi.fn<Catalog['stage']>(async (manifest: CerudendMigrationManifest) => {
      if (stateOf(manifest) === 'absent') {
        states.set(manifest.migrationId, 'staged')
      }
      return view(manifest)
    }),
    commit: vi.fn<Catalog['commit']>(async (manifest: CerudendMigrationManifest) => {
      if (stateOf(manifest) === 'staged') {
        states.set(manifest.migrationId, 'committed')
        destination.commits += 1
      }
      return view(manifest)
    }),
    abort: vi.fn<Catalog['abort']>(async (manifest: CerudendMigrationManifest) => {
      const aborted = stateOf(manifest) === 'staged'
      if (aborted) {
        states.set(manifest.migrationId, 'absent')
      }
      return { ...view(manifest), aborted, ...(aborted ? {} : { durableAbsent: true as const }) }
    }),
    abortByReference: vi.fn<Catalog['abortByReference']>(async (manifest) => {
      const identity = {
        migrationId: manifest.migrationId,
        manifestSha256: manifest.manifestSha256
      }
      if (stateOf(manifest) === 'committed') {
        return { ...identity, state: 'committed', aborted: false }
      }
      const aborted = stateOf(manifest) === 'staged'
      states.delete(manifest.migrationId)
      return { ...identity, state: 'absent', aborted, durableAbsent: true }
    }),
    stageChunk: vi.fn<Catalog['stageChunk']>(),
    readCapabilities: vi.fn<Catalog['readCapabilities']>(async () => []),
    stageBlobChunk: vi.fn<Catalog['stageBlobChunk']>()
  }
  return destination
}

/** A host server's real import, behind manifests sent as the RPC handler receives them. */
export function storeBackedCerudendMigrationDestination(server: Store): Catalog {
  const sent = (manifest: CerudendMigrationManifest): CerudendMigrationManifest => {
    const raw = JSON.parse(JSON.stringify(manifest))
    assertCerudendMigrationManifestDigest(raw)
    return parseCerudendMigrationManifest(raw)
  }
  return {
    readState: async (manifest) => server.getCerudendMigrationCatalogState(sent(manifest)),
    stage: async (manifest) => server.stageCerudendMigrationCatalog(sent(manifest)),
    commit: async (manifest) => server.commitStagedCerudendMigrationCatalog(sent(manifest)),
    abort: async (manifest) => {
      const result = server.abortStagedCerudendMigrationCatalog(sent(manifest))
      return result.aborted ? result : { ...result, durableAbsent: true as const }
    },
    abortByReference: async (reference) =>
      server.abortStagedCerudendMigrationCatalogByReference(reference),
    stageChunk: async (request) => server.stageCerudendMigrationSnapshotChunk(request),
    readCapabilities: async () => advertisedCerudendMigrationDestinationCapabilities(),
    stageBlobChunk: async (request) => server.stageCerudendMigrationBlobChunk(request)
  }
}
