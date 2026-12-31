import { parseCerudendMigrationSnapshotChunkResult } from '../../../../shared/cerudend-migration/cerudend-migration-scrollback'
import type {
  CerudendMigrationSnapshotChunkRequest,
  CerudendMigrationSnapshotChunkResult
} from '../../../../shared/cerudend-migration/cerudend-migration-scrollback'

import {
  findUnsupportedMigrationBlobKind,
  cerudendMigrationBlobKindUnsupportedBlocker,
  parseCerudendMigrationBlobChunkResult
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'

import type {
  CerudendMigrationBlobChunkRequest,
  CerudendMigrationBlobChunkResult
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'

import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { CatalogRequestOptions } from '../catalog/cerudend-migration-request'
import { sendSupportedMigrationRequest } from '../catalog/cerudend-migration-request'

export async function stageRemoteCerudendMigrationSnapshotChunk(
  pairingCode: string,
  request: CerudendMigrationSnapshotChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationSnapshotChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('cerudend_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'cerudend.migration.stageSnapshotChunk',
    request,
    options
  )
  if (!response.ok) {
    throw new Error(`cerudend_migration_snapshot_failed:${response.error.message}`)
  }
  return parseCerudendMigrationSnapshotChunkResult(response.result, request)
}

export async function stageRemoteCerudendMigrationBlobChunk(
  pairingCode: string,
  request: CerudendMigrationBlobChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<CerudendMigrationBlobChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('cerudend_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'cerudend.migration.stageBlobChunk',
    request,
    options,
    false,
    null,
    // Recheck every request so a downgraded destination cannot stage an unsupported blob kind.
    (capabilities) => {
      const unsupported = findUnsupportedMigrationBlobKind([request.blob], capabilities)
      if (unsupported) {
        throw new Error(cerudendMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`cerudend_migration_blob_failed:${response.error.message}`)
  }
  return parseCerudendMigrationBlobChunkResult(response.result, request)
}
