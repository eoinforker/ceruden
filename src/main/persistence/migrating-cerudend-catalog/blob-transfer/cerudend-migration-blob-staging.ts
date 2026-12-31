// The manifest omits blobs; descriptor filenames make staged uploads resumable after restart.
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  CERUDEND_MIGRATION_BLOB_KINDS,
  assertCerudendMigrationBlobSet,
  decodeCerudendMigrationBlobChunk,
  cerudendMigrationBlobIdentity,
  parseCerudendMigrationBlobDescriptor,
  sameCerudendMigrationBlob,
  type CerudendMigrationBlobChunkRequest,
  type CerudendMigrationBlobChunkResult,
  type CerudendMigrationBlobDescriptor,
  type CerudendMigrationBlobKind,
  type CerudendMigrationBlobUploadState
} from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  appendCerudendMigrationStagedChunk,
  ensureCerudendMigrationDirectory,
  inspectCerudendMigrationFinalFile,
  linkCerudendMigrationStagedFile,
  cerudendMigrationFileMatches,
  cerudendMigrationStagedFileSize,
  cerudendMigrationStagingDirectory,
  cerudendMigrationStagingKey,
  pruneCerudendMigrationKeyedDirectories,
  pruneCerudendMigrationStagingDirectories,
  removeCerudendMigrationStagingDirectory,
  requireStagedCerudendMigrationManifest,
  type CerudendMigrationRequestIdentity
} from './cerudend-migration-staged-file'

const RECEIVED_DIRECTORY = 'received'
const STAGED_BLOB_NAME = /^([^.]+)\.([a-f0-9]{64})\.([1-9][0-9]*)\.part$/

type CerudendMigrationBlobName = Pick<CerudendMigrationBlobDescriptor, 'blobKind' | 'key'>

type ReceivedBlobPathResolver = (
  root: string,
  manifest: CerudendMigrationRequestIdentity,
  descriptor: CerudendMigrationBlobName
) => string

const receivedDirectoryPath: ReceivedBlobPathResolver = (root, manifest, descriptor) =>
  join(receivedBlobsDirectory(root, manifest), descriptor.blobKind, descriptor.key)

const RECEIVED_BLOB_DESTINATIONS: Record<CerudendMigrationBlobKind, ReceivedBlobPathResolver> = {
  'terminal-restore-hints': receivedDirectoryPath,
  'shell-history': receivedDirectoryPath,
  'agent-session-records': receivedDirectoryPath,
  'terminal-history': receivedDirectoryPath,
  'automation-run-history': receivedDirectoryPath
}

export function getCerudendMigrationReceivedBlobPath(
  root: string,
  manifest: CerudendMigrationRequestIdentity,
  descriptor: CerudendMigrationBlobName
): string {
  return RECEIVED_BLOB_DESTINATIONS[descriptor.blobKind](root, manifest, descriptor)
}

export function listCerudendMigrationReceivedBlobNames(
  root: string,
  manifest: CerudendMigrationRequestIdentity,
  blobKind: CerudendMigrationBlobKind
): string[] {
  return readDirectory(join(receivedBlobsDirectory(root, manifest), blobKind))
}

export type CerudendMigrationBlobChunkStaging = {
  stagedManifest: CerudendMigrationManifest | null
  root: string
  request: CerudendMigrationBlobChunkRequest
}

export function stageCerudendMigrationBlobChunk(
  args: CerudendMigrationBlobChunkStaging
): CerudendMigrationBlobChunkResult {
  const manifest = requireStagedCerudendMigrationManifest(
    args.stagedManifest,
    args.request,
    'cerudend_migration_blob_catalog_not_staged'
  )
  const descriptor = parseCerudendMigrationBlobDescriptor(args.request.blob)
  const bytes = decodeCerudendMigrationBlobChunk(args.request.bytesBase64)
  const staged = stagedBlobDescriptors(args.root, manifest)
  const existing = staged.find(
    (entry) => cerudendMigrationBlobIdentity(entry) === cerudendMigrationBlobIdentity(descriptor)
  )
  if (existing && !sameCerudendMigrationBlob(existing, descriptor)) {
    // Replacing staged bytes requires abort and restage.
    throw new Error(`cerudend_migration_blob_descriptor_conflict:${descriptor.blobKind}`)
  }
  if (!existing) {
    assertCerudendMigrationBlobSet([...staged, descriptor])
  }
  const path = stagedBlobPath(args.root, manifest, descriptor)
  ensureCerudendMigrationDirectory(dirname(path))
  const receivedBytes = appendCerudendMigrationStagedChunk({
    channel: 'blob',
    path,
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    blobKind: descriptor.blobKind,
    key: descriptor.key,
    receivedBytes
  }
}

export function inspectCerudendMigrationBlobUploads(
  manifest: CerudendMigrationManifest,
  root: string
): CerudendMigrationBlobUploadState[] | undefined {
  const uploads = stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectReceivedBlob(root, manifest, descriptor) === 'matching'
        ? descriptor.byteLength
        : cerudendMigrationStagedFileSize(
            stagedBlobPath(root, manifest, descriptor),
            descriptor.byteLength
          )
  }))
  return uploads.length > 0 ? uploads : undefined
}

export function assertCerudendMigrationBlobsReady(
  manifest: CerudendMigrationManifest,
  root: string
): void {
  for (const upload of inspectCerudendMigrationBlobUploads(manifest, root) ?? []) {
    const label = `${upload.blobKind}:${upload.key}`
    const finalStatus = inspectReceivedBlob(root, manifest, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`cerudend_migration_blob_destination_conflict:${label}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`cerudend_migration_blob_incomplete:${label}`)
    }
    if (
      finalStatus !== 'matching' &&
      !cerudendMigrationFileMatches(stagedBlobPath(root, manifest, upload), upload)
    ) {
      throw new Error(`cerudend_migration_blob_digest_mismatch:${label}`)
    }
  }
}

/** Verified staged files; call after assertCerudendMigrationBlobsReady in the same synchronous turn. */
export function stagedCerudendMigrationBlobFiles(
  manifest: CerudendMigrationManifest,
  root: string
): { descriptor: CerudendMigrationBlobDescriptor; path: string }[] {
  return stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    descriptor,
    path: stagedBlobPath(root, manifest, descriptor)
  }))
}

/** A blob's verified bytes, staged or already moved to received by an earlier commit attempt. */
export function readCerudendMigrationBlob(
  manifest: CerudendMigrationManifest,
  root: string,
  descriptor: CerudendMigrationBlobDescriptor
): Buffer {
  for (const path of [
    stagedBlobPath(root, manifest, descriptor),
    getCerudendMigrationReceivedBlobPath(root, manifest, descriptor)
  ]) {
    if (cerudendMigrationFileMatches(path, descriptor)) {
      return readFileSync(path)
    }
  }
  throw new Error(`cerudend_migration_blob_incomplete:${descriptor.blobKind}:${descriptor.key}`)
}

/** Reject missing or extra blobs, including leftovers from another capture. */
export function assertCerudendMigrationBlobSetMatches(
  manifest: CerudendMigrationManifest,
  root: string,
  expected: readonly CerudendMigrationBlobDescriptor[]
): void {
  assertCerudendMigrationBlobSet(expected)
  const wanted = new Map(expected.map((entry) => [cerudendMigrationBlobIdentity(entry), entry]))
  const staged = stagedBlobDescriptors(root, manifest)
  const stagedIds = new Set(staged.map(cerudendMigrationBlobIdentity))
  for (const descriptor of staged) {
    const match = wanted.get(cerudendMigrationBlobIdentity(descriptor))
    if (!match || !sameCerudendMigrationBlob(match, descriptor)) {
      throw blobSetMismatch(descriptor)
    }
  }
  for (const identity of receivedBlobIdentities(root, manifest)) {
    if (!wanted.has(identity)) {
      throw new Error('cerudend_migration_blob_set_mismatch')
    }
  }
  for (const descriptor of expected) {
    // Previous commit attempts may have moved these bytes to received.
    if (
      !stagedIds.has(cerudendMigrationBlobIdentity(descriptor)) &&
      inspectReceivedBlob(root, manifest, descriptor) !== 'matching'
    ) {
      throw blobSetMismatch(descriptor)
    }
  }
}

/** Call assertCerudendMigrationBlobsReady in the same synchronous turn so no chunk can change verified bytes. */
export function commitCerudendMigrationBlobs(
  manifest: CerudendMigrationManifest,
  root: string
): void {
  const directories = new Set<string>()
  for (const descriptor of stagedBlobDescriptors(root, manifest)) {
    const finalPath = getCerudendMigrationReceivedBlobPath(root, manifest, descriptor)
    ensureCerudendMigrationDirectory(dirname(finalPath))
    linkCerudendMigrationStagedFile({
      stagedPath: stagedBlobPath(root, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `cerudend_migration_blob_destination_conflict:${descriptor.blobKind}:${descriptor.key}`
    })
    directories.add(dirname(finalPath))
  }
  for (const directory of directories) {
    syncDirectoryDurablySync(directory)
  }
  removeCerudendMigrationStagingDirectory(root, manifest)
}

/** Also remove blobs moved by a commit that never landed. */
export function abortCerudendMigrationBlobs(
  manifest: CerudendMigrationManifest,
  root: string
): void {
  removeCerudendMigrationStagingDirectory(root, manifest)
  rmSync(receivedBlobsDirectory(root, manifest), { recursive: true, force: true })
}

export function pruneCerudendMigrationBlobStaging(
  stagedManifests: readonly CerudendMigrationManifest[],
  committedMigrations: readonly CerudendMigrationRequestIdentity[],
  root: string
): void {
  pruneCerudendMigrationStagingDirectories(root, stagedManifests)
  pruneCerudendMigrationKeyedDirectories(join(root, RECEIVED_DIRECTORY), [
    ...stagedManifests,
    ...committedMigrations
  ])
}

function blobSetMismatch(descriptor: CerudendMigrationBlobDescriptor): Error {
  return new Error(`cerudend_migration_blob_set_mismatch:${descriptor.blobKind}:${descriptor.key}`)
}

function receivedBlobIdentities(root: string, manifest: CerudendMigrationManifest): string[] {
  const received = receivedBlobsDirectory(root, manifest)
  return CERUDEND_MIGRATION_BLOB_KINDS.flatMap((blobKind) =>
    readDirectory(join(received, blobKind)).map((key) =>
      cerudendMigrationBlobIdentity({ blobKind, key })
    )
  )
}

function stagedBlobDescriptors(
  root: string,
  manifest: CerudendMigrationManifest
): CerudendMigrationBlobDescriptor[] {
  const staging = cerudendMigrationStagingDirectory(root, manifest)
  const descriptors: CerudendMigrationBlobDescriptor[] = []
  for (const blobKind of CERUDEND_MIGRATION_BLOB_KINDS) {
    for (const name of readDirectory(join(staging, blobKind))) {
      const match = STAGED_BLOB_NAME.exec(name)
      if (!match) {
        continue
      }
      try {
        descriptors.push(
          parseCerudendMigrationBlobDescriptor({
            blobKind,
            key: match[1],
            sha256: match[2],
            byteLength: Number(match[3])
          })
        )
      } catch {
        // Foreign names cannot belong to the staged set.
      }
    }
  }
  return descriptors
}

function readDirectory(path: string): string[] {
  try {
    return readdirSync(path).sort()
  } catch {
    return []
  }
}

function inspectReceivedBlob(
  root: string,
  manifest: CerudendMigrationManifest,
  descriptor: CerudendMigrationBlobDescriptor
): 'absent' | 'matching' | 'conflict' {
  return inspectCerudendMigrationFinalFile(
    getCerudendMigrationReceivedBlobPath(root, manifest, descriptor),
    descriptor
  )
}

function receivedBlobsDirectory(root: string, manifest: CerudendMigrationRequestIdentity): string {
  return join(root, RECEIVED_DIRECTORY, cerudendMigrationStagingKey(manifest))
}

function stagedBlobPath(
  root: string,
  manifest: CerudendMigrationManifest,
  descriptor: CerudendMigrationBlobDescriptor
): string {
  return join(
    cerudendMigrationStagingDirectory(root, manifest),
    descriptor.blobKind,
    `${descriptor.key}.${descriptor.sha256}.${descriptor.byteLength}.part`
  )
}
