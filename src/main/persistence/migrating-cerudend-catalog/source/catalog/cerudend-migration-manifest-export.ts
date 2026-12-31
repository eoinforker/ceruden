import { createHash, randomUUID } from 'node:crypto'

import {
  CERUDEND_MIGRATION_MANIFEST_VERSION,
  parseCerudendMigrationManifest
} from '../../../../../shared/cerudend-migration/cerudend-migration-manifest-validation'

import type {
  CerudendMigrationCatalogPayload,
  CerudendMigrationManifest
} from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'

import {
  CERUDEND_MIGRATION_BLOB_KIND_CONTRACTS,
  type CerudendMigrationBlobDescriptor
} from '../../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'

import {
  cerudendMigrationAutomationRunHistoryBlob,
  serializeCerudendMigrationAutomationRunHistory,
  withCerudendMigrationAutomationRunHistory
} from '../../../../../shared/cerudend-migration/cerudend-migration-automation-run-history'

import type { SshTarget } from '../../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../loading-store/store'
import { collectCerudendMigrationSourceCatalog } from './cerudend-source-catalog'
import { computeCerudendMigrationManifestSha256 } from '../../../../cerudend/migration/cerudend-migration-manifest-digest'
import {
  IDENTITY_CERUDEND_MIGRATION_PATH_REWRITER,
  rewriteCerudendMigrationPayloadPaths,
  type CerudendMigrationPathRewriter
} from '../../path-rewrite/cerudend-migration-path-rewrite'

import {
  CERUDEND_MIGRATION_MANIFEST_TOO_LARGE,
  describeOversizedCerudendMigrationPayload
} from '../../../../managed-server/migration/catalog/cerudend-migration-payload-capacity'

import { formatFileSize } from '../../../../../shared/text/format-bytes'

import { hasDormantState } from '../dormancy/cerudend-migration-dormant-state'

export type CerudendMigrationExportStore = Pick<
  Store,
  | 'collectCerudendMigrationSourceDormantState'
  | 'getFolderWorkspaces'
  | 'getProjectGroups'
  | 'getRepos'
> & {
  /** Groups the server's record wins for: still read for row ownership, never exported. */
  serverOwnedProjectGroupIds?: ReadonlySet<string>
}

export type CerudendMigrationManifestExportOptions = {
  migrationId?: string
  now?: () => Date
  destinationEnvironmentId?: string
  onlyCatalog?: CerudendMigrationCatalogIds
  /** Maps source paths to destination paths before signing; identity for an SSH host. */
  rewrite?: CerudendMigrationPathRewriter
  /** Re-export a journal written before run history moved out of the manifest, as it was signed. */
  inlineAutomationRuns?: boolean
}

export type CerudendMigrationExportedBlob = {
  descriptor: CerudendMigrationBlobDescriptor
  bytes: Buffer
}

export type CerudendMigrationManifestExport = {
  manifest: CerudendMigrationManifest
  /** The bytes of every blob the manifest names. */
  blobs: CerudendMigrationExportedBlob[]
}

export function createCerudendMigrationManifest(
  store: CerudendMigrationExportStore,
  target: SshTarget,
  options: CerudendMigrationManifestExportOptions = {}
): CerudendMigrationManifest {
  return exportCerudendMigrationManifest(store, target, options).manifest
}

export function exportCerudendMigrationManifest(
  store: CerudendMigrationExportStore,
  target: SshTarget,
  options: CerudendMigrationManifestExportOptions = {}
): CerudendMigrationManifestExport {
  const rewrite = options.rewrite ?? IDENTITY_CERUDEND_MIGRATION_PATH_REWRITER
  const collected = restrictCatalog(
    collectCerudendMigrationSourceCatalog(store, target),
    options.onlyCatalog
  )
  const serverOwned = store.serverOwnedProjectGroupIds
  const sourcePayload = serverOwned
    ? {
        ...collected,
        projectGroups: collected.projectGroups.filter((group) => !serverOwned.has(group.id))
      }
    : collected
  const source = {
    sshTargetId: target.id,
    sshTargetGeneration: target.generation ?? null,
    targetLabel: target.label
  }
  const dormantState = store.collectCerudendMigrationSourceDormantState(
    source,
    sourcePayload,
    options.destinationEnvironmentId
  )
  // Select dormant state using source identities before rewriting destination paths.
  const rewritten = rewriteCerudendMigrationPayloadPaths(
    { ...sourcePayload, ...(hasDormantState(dormantState) ? { dormantState } : {}) },
    rewrite
  )
  const { payload, runHistory } = options.inlineAutomationRuns
    ? { payload: rewritten, runHistory: null }
    : moveAutomationRunsToBlob(rewritten)
  const unsigned = {
    version: CERUDEND_MIGRATION_MANIFEST_VERSION,
    migrationId: options.migrationId ?? randomUUID(),
    createdAt: (options.now ?? (() => new Date()))().toISOString(),
    source,
    payload,
    ...(options.destinationEnvironmentId
      ? { destinationEnvironmentId: options.destinationEnvironmentId }
      : {})
  }
  try {
    // Sign what the journal and the host read back: the parsed form (the parser keeps only the fields
    // it knows) of the JSON (a value with toJSON serializes differently), never the live objects.
    const { manifestSha256: _unsigned, ...normalized } = parseCerudendMigrationManifest({
      ...JSON.parse(JSON.stringify(unsigned)),
      manifestSha256: UNSIGNED_DIGEST
    })
    if (runHistory) {
      // Refuse here what the destination's commit would refuse, while nothing is fenced.
      withCerudendMigrationAutomationRunHistory(normalized, runHistory.bytes.toString('utf8'))
    }
    return {
      manifest: {
        ...normalized,
        manifestSha256: computeCerudendMigrationManifestSha256(normalized)
      },
      blobs: runHistory ? [runHistory] : []
    }
  } catch (error) {
    if (error instanceof Error && error.message === CERUDEND_MIGRATION_MANIFEST_TOO_LARGE) {
      throw new Error(describeOversizedCerudendMigrationPayload(payload))
    }
    throw error
  }
}

/** Run history scales with every run ever kept, so it travels beside the manifest, never in it. */
function moveAutomationRunsToBlob(payload: CerudendMigrationCatalogPayload): {
  payload: CerudendMigrationCatalogPayload
  runHistory: CerudendMigrationExportedBlob | null
} {
  if (!payload.dormantState?.automationRuns?.length) {
    return { payload, runHistory: null }
  }
  const { automationRuns, ...dormantState } = payload.dormantState
  // The JSON round trip matches what the manifest's own normalization keeps.
  const bytes = Buffer.from(
    serializeCerudendMigrationAutomationRunHistory(JSON.parse(JSON.stringify(automationRuns))),
    'utf8'
  )
  const maxBytes = CERUDEND_MIGRATION_BLOB_KIND_CONTRACTS['automation-run-history'].maxBytes
  if (bytes.length > maxBytes) {
    throw new Error(
      `This SSH host's automation run history is too large to move to its Ceruden server ` +
        `(${formatFileSize(bytes.length, 'up')}, limit ${formatFileSize(maxBytes, 'down')}). ` +
        `Delete automations you no longer need from this host's projects; their run history goes ` +
        `with them. Then reconnect. ` +
        `(cerudend_migration_automation_run_history_too_large)`
    )
  }
  const ref = { sha256: createHash('sha256').update(bytes).digest('hex'), byteLength: bytes.length }
  return {
    payload: {
      ...payload,
      dormantState: { ...dormantState, automationRunHistory: ref }
    },
    runHistory: { descriptor: cerudendMigrationAutomationRunHistoryBlob(ref), bytes }
  }
}

const UNSIGNED_DIGEST = '0'.repeat(64)

export type CerudendMigrationCatalogIds = {
  repositoryIds: ReadonlySet<string>
  folderWorkspaceIds: ReadonlySet<string>
  projectGroupIds: ReadonlySet<string>
}

export function cerudendMigrationCatalogIds(
  payloads: readonly CerudendMigrationCatalogPayload[]
): CerudendMigrationCatalogIds {
  return {
    repositoryIds: new Set(payloads.flatMap((p) => p.repositories.map((row) => row.id))),
    folderWorkspaceIds: new Set(payloads.flatMap((p) => p.folderWorkspaces.map((row) => row.id))),
    projectGroupIds: new Set(payloads.flatMap((p) => p.projectGroups.map((row) => row.id)))
  }
}

function restrictCatalog(
  payload: CerudendMigrationCatalogPayload,
  ids: CerudendMigrationCatalogIds | undefined
): CerudendMigrationCatalogPayload {
  if (!ids) {
    return payload
  }
  return {
    repositories: payload.repositories.filter((row) => ids.repositoryIds.has(row.id)),
    folderWorkspaces: payload.folderWorkspaces.filter((row) => ids.folderWorkspaceIds.has(row.id)),
    projectGroups: payload.projectGroups.filter((row) => ids.projectGroupIds.has(row.id))
  }
}
