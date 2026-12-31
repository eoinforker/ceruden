import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import {
  decodeCerudendMigrationSnapshotChunk,
  type CerudendMigrationSnapshotChunkRequest,
  type CerudendMigrationSnapshotChunkResult,
  type CerudendMigrationSnapshotUploadState,
  type CerudendMigrationTerminalScrollbackSnapshot
} from '../../../../shared/cerudend-migration/cerudend-migration-scrollback'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getTerminalScrollbackSnapshotPath,
  getTerminalScrollbackSnapshotRoot,
  type TerminalScrollbackSnapshotStorage
} from '../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  appendCerudendMigrationStagedChunk,
  ensureCerudendMigrationDirectory,
  inspectCerudendMigrationFinalFile,
  linkCerudendMigrationStagedFile,
  cerudendMigrationFileMatches,
  cerudendMigrationStagedFileSize,
  cerudendMigrationStagingDirectory,
  pruneCerudendMigrationStagingDirectories,
  removeCerudendMigrationStagingDirectory,
  requireStagedCerudendMigrationManifest
} from '../blob-transfer/cerudend-migration-staged-file'

/** Only the staged manifest's snapshots may receive chunks; retried ranges must match. */
export function stageCerudendMigrationSnapshotChunk(args: {
  stagedManifest: CerudendMigrationManifest | null
  storage: TerminalScrollbackSnapshotStorage
  request: CerudendMigrationSnapshotChunkRequest
}): CerudendMigrationSnapshotChunkResult {
  const manifest = requireStagedCerudendMigrationManifest(
    args.stagedManifest,
    args.request,
    'cerudend_migration_snapshot_catalog_not_staged'
  )
  const descriptor = requireDescriptor(manifest, args.request.ref)
  const bytes = decodeCerudendMigrationSnapshotChunk(args.request.bytesBase64)
  ensureCerudendMigrationDirectory(stagingDirectory(args.storage, manifest))
  const acknowledgedOffset = appendCerudendMigrationStagedChunk({
    channel: 'snapshot',
    path: stagedSnapshotPath(args.storage, manifest, descriptor),
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    ref: args.request.ref,
    acknowledgedOffset
  }
}

export function inspectCerudendMigrationSnapshotUploads(
  manifest: CerudendMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): CerudendMigrationSnapshotUploadState[] | undefined {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  if (snapshots.length === 0) {
    return undefined
  }
  return snapshots.map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectFinalSnapshot(storage, descriptor) === 'matching'
        ? descriptor.byteLength
        : cerudendMigrationStagedFileSize(
            stagedSnapshotPath(storage, manifest, descriptor),
            descriptor.byteLength
          )
  }))
}

export function assertCerudendMigrationSnapshotsReady(
  manifest: CerudendMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  for (const upload of inspectCerudendMigrationSnapshotUploads(manifest, storage) ?? []) {
    const finalStatus = inspectFinalSnapshot(storage, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`cerudend_migration_snapshot_destination_conflict:${upload.ref}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`cerudend_migration_snapshot_incomplete:${upload.ref}`)
    }
    const path =
      finalStatus === 'matching'
        ? getTerminalScrollbackSnapshotPath(upload.ref, storage)
        : stagedSnapshotPath(storage, manifest, upload)
    if (!path || !cerudendMigrationFileMatches(path, upload)) {
      throw new Error(`cerudend_migration_snapshot_digest_mismatch:${upload.ref}`)
    }
  }
}

export function commitCerudendMigrationSnapshots(
  manifest: CerudendMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  assertCerudendMigrationSnapshotsReady(manifest, storage)
  const root = getTerminalScrollbackSnapshotRoot(storage)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  for (const descriptor of snapshots) {
    const finalPath = getTerminalScrollbackSnapshotPath(descriptor.ref, storage)
    if (!finalPath) {
      throw new Error('cerudend_migration_snapshot_ref_invalid')
    }
    linkCerudendMigrationStagedFile({
      stagedPath: stagedSnapshotPath(storage, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `cerudend_migration_snapshot_destination_conflict:${descriptor.ref}`
    })
  }
  syncDirectoryDurablySync(root)
  removeCerudendMigrationStagingDirectory(root, manifest)
}

export function abortCerudendMigrationSnapshots(
  manifest: CerudendMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  removeCerudendMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

export function pruneCerudendMigrationSnapshotStaging(
  stagedManifests: readonly CerudendMigrationManifest[],
  storage: TerminalScrollbackSnapshotStorage
): void {
  pruneCerudendMigrationStagingDirectories(
    getTerminalScrollbackSnapshotRoot(storage),
    stagedManifests
  )
}

function requireDescriptor(
  manifest: CerudendMigrationManifest,
  ref: string
): CerudendMigrationTerminalScrollbackSnapshot {
  const descriptor = manifest.payload.dormantState?.terminalScrollbackSnapshots?.find(
    (entry) => entry.ref === ref
  )
  if (!descriptor) {
    throw new Error('cerudend_migration_snapshot_unknown')
  }
  return descriptor
}

function inspectFinalSnapshot(
  storage: TerminalScrollbackSnapshotStorage,
  descriptor: CerudendMigrationTerminalScrollbackSnapshot
): 'absent' | 'matching' | 'conflict' {
  return inspectCerudendMigrationFinalFile(
    getTerminalScrollbackSnapshotPath(descriptor.ref, storage),
    descriptor
  )
}

function stagingDirectory(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: CerudendMigrationManifest
): string {
  return cerudendMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

function stagedSnapshotPath(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: CerudendMigrationManifest,
  descriptor: CerudendMigrationTerminalScrollbackSnapshot
): string {
  return join(stagingDirectory(storage, manifest), `${descriptor.ref}.${descriptor.sha256}.part`)
}
