/** Check every blob kind against destination capabilities before uploading. Resume from staged offsets and confirm lost acknowledgements by re-reading state; never assume delivery or silently omit unsupported data. */
import {
  CERUDEND_MIGRATION_BLOB_CHUNK_BYTES,
  type CerudendMigrationBlobChunkRequest,
  type CerudendMigrationBlobChunkResult,
  type CerudendMigrationBlobDescriptor,
  assertCerudendMigrationBlobSet,
  findUnsupportedMigrationBlobKind,
  cerudendMigrationBlobIdentity,
  cerudendMigrationBlobKindUnsupportedBlocker,
  sameCerudendMigrationBlob
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type {
  CerudendMigrationCatalogState,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'

export type CerudendMigrationBlobSource = {
  /** Return the descriptor's exact hashed bytes at offset, up to maxBytes. */
  readChunk: (
    descriptor: CerudendMigrationBlobDescriptor,
    offset: number,
    maxBytes: number
  ) => Promise<Buffer>
}

export type CerudendMigrationBlobDestination = {
  readCapabilities: () => Promise<readonly string[]>
  readState: (manifest: CerudendMigrationManifest) => Promise<CerudendMigrationCatalogState>
  stageChunk: (
    request: CerudendMigrationBlobChunkRequest
  ) => Promise<CerudendMigrationBlobChunkResult>
}

/** Serve exported bytes, refusing any descriptor they were not exported as. */
export function exportedCerudendMigrationBlobSource(
  blobs: readonly { descriptor: CerudendMigrationBlobDescriptor; bytes: Buffer }[]
): CerudendMigrationBlobSource {
  return {
    readChunk: async (descriptor, offset, maxBytes) => {
      const blob = blobs.find((entry) => sameCerudendMigrationBlob(entry.descriptor, descriptor))
      if (!blob) {
        throw new Error(`cerudend_migration_source_blob_changed:${descriptor.blobKind}`)
      }
      return blob.bytes.subarray(offset, offset + maxBytes)
    }
  }
}

type CerudendMigrationBlobTransfer = {
  source: CerudendMigrationBlobSource
  manifest: CerudendMigrationManifest
  blobs: readonly CerudendMigrationBlobDescriptor[]
  destination: CerudendMigrationBlobDestination
}

type StagedCatalogState = Extract<CerudendMigrationCatalogState, { state: 'staged' }>

export async function transferCerudendMigrationBlobs(
  transfer: CerudendMigrationBlobTransfer
): Promise<void> {
  if (transfer.blobs.length === 0) {
    return
  }
  assertCerudendMigrationBlobSet(transfer.blobs)
  const unsupported = findUnsupportedMigrationBlobKind(
    transfer.blobs,
    await transfer.destination.readCapabilities()
  )
  if (unsupported) {
    throw new Error(cerudendMigrationBlobKindUnsupportedBlocker(unsupported))
  }
  const offsets = receivedOffsets(transfer, await readStagedState(transfer))
  for (const blob of transfer.blobs) {
    let offset = offsets.get(cerudendMigrationBlobIdentity(blob)) ?? 0
    while (offset < blob.byteLength) {
      const bytes = await transfer.source.readChunk(
        blob,
        offset,
        Math.min(CERUDEND_MIGRATION_BLOB_CHUNK_BYTES, blob.byteLength - offset)
      )
      if (
        bytes.length === 0 ||
        bytes.length > CERUDEND_MIGRATION_BLOB_CHUNK_BYTES ||
        offset + bytes.length > blob.byteLength
      ) {
        throw new Error(`cerudend_migration_source_blob_changed:${blob.blobKind}`)
      }
      const request: CerudendMigrationBlobChunkRequest = {
        migrationId: transfer.manifest.migrationId,
        manifestSha256: transfer.manifest.manifestSha256,
        blob: { ...blob },
        offset,
        bytesBase64: bytes.toString('base64')
      }
      offset = await stageChunkWithRecovery(transfer, request, offset + bytes.length)
    }
  }
  assertAllReceived(transfer, await readStagedState(transfer))
}

async function readStagedState(
  transfer: CerudendMigrationBlobTransfer
): Promise<StagedCatalogState> {
  const state = await transfer.destination.readState(transfer.manifest)
  if (state.state !== 'staged') {
    throw new Error('cerudend_migration_blob_catalog_not_staged')
  }
  return state
}

function receivedOffsets(
  transfer: CerudendMigrationBlobTransfer,
  state: StagedCatalogState
): Map<string, number> {
  const wanted = new Map(transfer.blobs.map((blob) => [cerudendMigrationBlobIdentity(blob), blob]))
  const offsets = new Map<string, number>()
  for (const upload of state.blobUploads ?? []) {
    const blob = wanted.get(cerudendMigrationBlobIdentity(upload))
    // A reused key with different bytes is another capture; restaging would mix them.
    if (!blob || !sameCerudendMigrationBlob(blob, upload)) {
      throw new Error(`cerudend_migration_blob_descriptor_conflict:${upload.blobKind}`)
    }
    offsets.set(cerudendMigrationBlobIdentity(upload), upload.receivedBytes)
  }
  return offsets
}

function assertAllReceived(
  transfer: CerudendMigrationBlobTransfer,
  state: StagedCatalogState
): void {
  const received = receivedOffsets(transfer, state)
  for (const blob of transfer.blobs) {
    if (received.get(cerudendMigrationBlobIdentity(blob)) !== blob.byteLength) {
      throw new Error(`cerudend_migration_blob_transfer_incomplete:${blob.blobKind}`)
    }
  }
}

async function stageChunkWithRecovery(
  transfer: CerudendMigrationBlobTransfer,
  request: CerudendMigrationBlobChunkRequest,
  expectedOffset: number
): Promise<number> {
  try {
    const result = await transfer.destination.stageChunk(request)
    if (result.receivedBytes !== expectedOffset) {
      throw new Error('cerudend_migration_blob_ack_invalid')
    }
    return result.receivedBytes
  } catch (error) {
    try {
      const observed = await transfer.destination.readState(transfer.manifest)
      const received =
        observed.state === 'staged'
          ? observed.blobUploads?.find(
              (entry) =>
                cerudendMigrationBlobIdentity(entry) === cerudendMigrationBlobIdentity(request.blob)
            )?.receivedBytes
          : undefined
      if (received === expectedOffset) {
        return received
      }
    } catch {
      // Unverifiable chunks retain the original failure.
    }
    throw error
  }
}
