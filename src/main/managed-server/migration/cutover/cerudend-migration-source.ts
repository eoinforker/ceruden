/** Expose fenced-source checks/release through the cutover port; conversion owns terminal assessment, export and fence acquisition. */
import type { CerudendMigrationSourceKind } from '../../../../shared/cerudend-migration/cerudend-migration-source-kind'
import type {
  CerudendMigrationCatalogPayload,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type { CerudendMigrationSourceCutover } from '../../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import type {
  CerudendMigrationExportedBlob,
  CerudendMigrationManifestExportOptions
} from '../../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import type {
  CerudendMigrationFenceResult,
  CerudendMigrationFenceState
} from '../../../ssh/migration-source/cerudend-migration-source-fence'
import type { CerudendMigrationTerminalVerdict } from '../../../ssh/migration-source/cerudend-migration-terminal-gate'

export type CerudendMigrationSourceCutoverPort = {
  /** Before every stage and commit; throws unless the fenced source still matches the journal.
   * Returns the bytes of the blobs its manifest names, which that match proves are the journaled ones. */
  verifyFence: (cutover: CerudendMigrationSourceCutover) => CerudendMigrationExportedBlob[]
  /** Drops the fence, then the journal; only on proof the destination holds nothing. */
  releaseFence: (cutover: CerudendMigrationSourceCutover) => Promise<void>
}

type CerudendMigrationFenceAcquireArgs = {
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: CerudendMigrationTerminalVerdict
  now?: () => Date
  signal?: AbortSignal
}

export type CerudendMigrationSource = CerudendMigrationSourceCutoverPort & {
  readonly kind: CerudendMigrationSourceKind
  readonly journalKey: string
  collectCatalog: () => CerudendMigrationCatalogPayload
  /** Rewrite paths before signing; export must not mutate source. */
  exportManifest: (options?: CerudendMigrationManifestExportOptions) => CerudendMigrationManifest
  /** Before the fence. Loss of contact is `unverifiable`, never `exited`. */
  assessTerminals: () => Promise<CerudendMigrationTerminalVerdict>
  retireProvenExitedTerminals: (proof: CerudendMigrationTerminalVerdict) => void
  /** Throws when the journal cannot be read: an unreadable record keeps the source fenced. */
  resolveFence: () => CerudendMigrationFenceState
  /** Journal, then fence, then flush, then the terminal re-check under the fence. */
  acquireFence: (args: CerudendMigrationFenceAcquireArgs) => Promise<CerudendMigrationFenceResult>
}
