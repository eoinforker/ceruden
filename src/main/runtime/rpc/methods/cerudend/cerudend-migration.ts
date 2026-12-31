import type { z } from 'zod'
import {
  CerudendMigrationCatalogParams,
  CerudendMigrationCatalogReferenceParams,
  CerudendMigrationCommitCatalogParams
} from '../../../../../shared/rpc-contract/host-management/cerudend-migration-params'
import { parseCerudendMigrationManifest } from '../../../../../shared/cerudend-migration/cerudend-migration-manifest-validation'
import { CerudendMigrationSnapshotChunkRequestSchema } from '../../../../../shared/cerudend-migration/cerudend-migration-scrollback'
import { CerudendMigrationBlobChunkRequestSchema } from '../../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import { assertCerudendMigrationManifestDigest } from '../../../../cerudend/migration/cerudend-migration-manifest-digest'
import { assertCerudendMigrationSourceServedHere } from '../../../../cerudend/migration/cerudend-migration-wsl-destination'
import { defineMethod, type RpcContext } from '../../core'

export const CERUDEND_MIGRATION_METHODS = [
  defineMethod({
    name: 'cerudend.migration.stageCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageCerudendMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'cerudend.migration.commitCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationCommitCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.commitStagedCerudendMigrationCatalog(migrationManifest(params), {
        signal: context.signal,
        ...(params.expectedBlobs ? { expectedBlobs: params.expectedBlobs } : {})
      })
    }
  }),
  defineMethod({
    name: 'cerudend.migration.stageSnapshotChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationSnapshotChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageCerudendMigrationSnapshotChunk(params)
    }
  }),
  // A separate method, not a field on stageSnapshotChunk: an older host would strip the field and
  // stage the bytes as a snapshot.
  defineMethod({
    name: 'cerudend.migration.stageBlobChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationBlobChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageCerudendMigrationBlobChunk(params)
    }
  }),
  defineMethod({
    name: 'cerudend.migration.abortCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedCerudendMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  // Why a reference: a source fenced on a manifest no request can carry must still be releasable.
  defineMethod({
    name: 'cerudend.migration.abortCatalogByReference',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationCatalogReferenceParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedCerudendMigrationCatalogByReference(params, {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'cerudend.migration.catalogState',
    permission: 'host-admin',
    share: 'not-shared',
    params: CerudendMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.getCerudendMigrationCatalogState(migrationManifest(params))
    }
  })
]

function migrationManifest(params: z.infer<typeof CerudendMigrationCatalogParams>) {
  const manifest = parseCerudendMigrationManifest(params.manifest)
  // Raw, not parsed: parsing drops fields this host predates, which a newer client signed.
  assertCerudendMigrationManifestDigest(params.manifest)
  assertCerudendMigrationSourceServedHere(manifest.source)
  return manifest
}

function requireMigrationRuntimeClient(context: RpcContext): void {
  if (context.clientKind !== 'runtime' || !context.pairedDeviceId) {
    throw new Error('cerudend_migration_runtime_client_required')
  }
}
