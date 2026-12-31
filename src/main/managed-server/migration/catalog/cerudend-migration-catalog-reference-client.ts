import { parseCerudendMigrationCatalogReferenceAbortResult } from '../../../../shared/cerudend-migration/cerudend-migration-catalog-state'
import type {
  CerudendMigrationCatalogReference,
  CerudendMigrationCatalogReferenceAbortResult
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { CERUDEND_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/cerudend-runtime-capabilities'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import {
  CERUDEND_MIGRATION_DESTINATION_UNSUPPORTED,
  sendSupportedMigrationRequest,
  type CatalogRequestOptions
} from './cerudend-migration-request'

/** Unlike migration-unsupported, this refusal cannot prove no earlier stage exists. */
export const CERUDEND_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED =
  'cerudend_migration_destination_abort_by_reference_unsupported:Update Ceruden on this host to cancel this move.'

/** Abort by manifest identity when the full request cannot fit the sealed frame. */
export async function abortRemoteCerudendMigrationCatalogByReference(
  pairingCode: string,
  manifest: CerudendMigrationCatalogReference,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationCatalogReferenceAbortResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('cerudend_migration_pairing_code_invalid')
  }
  let supportsReference = false
  let response: RuntimeRpcResponse<unknown>
  try {
    response = await sendSupportedMigrationRequest(
      pairing,
      'cerudend.migration.abortCatalogByReference',
      { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 },
      options,
      false,
      null,
      (capabilities) => {
        supportsReference = capabilities.includes(
          CERUDEND_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY
        )
        if (!supportsReference) {
          throw new Error(CERUDEND_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
        }
      }
    )
  } catch (error) {
    // A missing method on a host that advertised it proves nothing about what it staged.
    if (
      supportsReference &&
      error instanceof Error &&
      error.message === CERUDEND_MIGRATION_DESTINATION_UNSUPPORTED
    ) {
      throw new Error(CERUDEND_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
    }
    throw error
  }
  if (!response.ok) {
    throw new Error(`cerudend_migration_abort_failed:${response.error.message}`)
  }
  return parseCerudendMigrationCatalogReferenceAbortResult(response.result, manifest)
}
