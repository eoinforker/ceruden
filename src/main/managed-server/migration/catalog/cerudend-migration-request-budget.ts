import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import {
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES,
  REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES
} from '../../../../shared/remote-runtime/remote-runtime-memory-limits'
import { describeOversizedCerudendMigrationPayload } from './cerudend-migration-payload-capacity'

/** The largest catalog-request params that still fit the host's sealed inbound frame. */
export const CERUDEND_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES =
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES - REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES

/** Reject oversized manifest requests before fencing: stage/state/full abort would all exceed the sealed frame and close its socket. */
export function assertCerudendMigrationRequestFits(params: {
  manifest: CerudendMigrationManifest
}): void {
  if (!cerudendMigrationRequestFits(params)) {
    throw new Error(
      describeOversizedCerudendMigrationPayload(
        params.manifest.payload,
        CERUDEND_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
      )
    )
  }
}

export function cerudendMigrationRequestFits(params: {
  manifest: CerudendMigrationManifest
}): boolean {
  return (
    Buffer.byteLength(JSON.stringify(params), 'utf8') <=
    CERUDEND_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
  )
}
