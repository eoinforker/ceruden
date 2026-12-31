/** Subtract earlier migrations' currently retained rows/state; export only additions. Never merge overlapping old source copies over server-owned state. */
import type {
  CerudendDeltaMovePreview,
  CerudendDeltaMoveRow
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type {
  CerudendMigrationCatalogPayload,
  CerudendMigrationManifest
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import {
  isRetainedCerudendMigrationSourceCutover,
  type CerudendMigrationSourceCutover
} from '../../../../shared/cerudend-migration/cerudend-migration-source-cutover'

import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import { collectCerudendMigrationSourceCatalog } from '../../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-source-catalog'
import { listCerudendMigrationCutoverChainForTarget } from '../../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import {
  createCerudendMigrationManifest,
  cerudendMigrationCatalogIds,
  type CerudendMigrationCatalogIds
} from '../../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import type { CerudendMigrationSnapshotSource } from '../transfers/cerudend-migration-snapshot-coordinator'
import { collectUntransferredDependentBlockers } from '../../../ssh/targets/ssh-target-cerudend-dependents'
import type { CerudendMigrationPreflightStore } from '../../../ssh/targets/ssh-target-cerudend-preflight'

export type CerudendDeltaSourceStore = CerudendMigrationPreflightStore &
  CerudendMigrationSnapshotSource

export function unfinishedCerudendDelta(
  chain: readonly CerudendMigrationSourceCutover[]
): CerudendMigrationSourceCutover | null {
  const head = chain.at(-1)
  return head?.supersedesMigrationId &&
    head.phase !== 'source-retired' &&
    !isRetainedCerudendMigrationSourceCutover(head)
    ? head
    : null
}

export function committedCerudendMigrationChain(
  chain: readonly CerudendMigrationSourceCutover[]
): CerudendMigrationSourceCutover[] {
  return (unfinishedCerudendDelta(chain) ? chain.slice(0, -1) : chain).filter(
    (cutover) => cutover.phase === 'destination-committed' || cutover.phase === 'source-retired'
  )
}

export function cerudendDeltaSourceStore(
  store: Store,
  target: SshTarget,
  moved: readonly CerudendMigrationSourceCutover[],
  /** Older interrupted deltas may still include server-owned groups. */
  journaled?: CerudendMigrationManifest
): CerudendDeltaSourceStore {
  const ids = cerudendMigrationCatalogIds(moved.map((cutover) => cutover.manifest.payload))
  // Never move projects/groups already owned through earlier links.
  const linked = moved.flatMap((cutover) => cutover.linkedRepositoryIds ?? [])
  const linkedGroups = moved.flatMap((cutover) => cutover.linkedProjectGroupIds ?? [])
  const linkedFolders = moved.flatMap((cutover) => cutover.linkedFolderWorkspaceIds ?? [])
  // New rows reference server-owned groups; exporting retained copies could overwrite newer server edits.
  const serverGroups = new Set([...ids.projectGroupIds, ...linkedGroups])
  const exported = new Set(journaled?.payload.projectGroups.map((group) => group.id))
  return cerudendSourceStoreWithout(
    store,
    target,
    {
      ...ids,
      repositoryIds: new Set([...ids.repositoryIds, ...linked]),
      folderWorkspaceIds: new Set([...ids.folderWorkspaceIds, ...linkedFolders]),
      projectGroupIds: serverGroups
    },
    moved.at(-1)?.destinationEnvironmentId,
    new Set([...serverGroups].filter((id) => !exported.has(id)))
  )
}

export function cerudendSourceStoreWithout(
  store: Store,
  target: SshTarget,
  owned: CerudendMigrationCatalogIds,
  destinationEnvironmentId: string | undefined,
  /** Groups the server's record wins for: never exported, even while a moving row sits in one. */
  serverGroupIds: ReadonlySet<string> = new Set()
): CerudendDeltaSourceStore {
  const ownedNow = createCerudendMigrationManifest(store, target, {
    destinationEnvironmentId,
    onlyCatalog: owned
  })
  const view = store.createCerudendMigrationDeltaView(ownedNow)
  return {
    ...view,
    serverOwnedProjectGroupIds: serverGroupIds,
    getSshTarget: (id) => store.getSshTarget(id),
    getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id),
    readCerudendMigrationSourceSnapshotChunk: (...args) =>
      store.readCerudendMigrationSourceSnapshotChunk(...args)
  }
}

export type CerudendDeltaMovePlan = CerudendDeltaMovePreview & {
  manifest: CerudendMigrationManifest
  moved: CerudendMigrationSourceCutover[]
  head: CerudendMigrationSourceCutover
  resumes: CerudendMigrationSourceCutover | null
  source: CerudendDeltaSourceStore
}

export function planCerudendDeltaMove(
  userDataPath: string,
  store: Store,
  target: SshTarget,
  options: { migrationId?: string; now?: () => Date } = {}
): CerudendDeltaMovePlan {
  const environmentId = target.cerudendFence?.environmentId
  if (!environmentId || !target.cerudendFence?.sourceChangedAt) {
    throw new Error('cerudend_delta_not_changed')
  }
  const chain = listCerudendMigrationCutoverChainForTarget(userDataPath, target.id)
  const resumes = unfinishedCerudendDelta(chain)
  const moved = committedCerudendMigrationChain(chain)
  const head = chain.at(resumes ? -2 : -1)
  if (
    !head ||
    !isRetainedCerudendMigrationSourceCutover(head) ||
    moved.at(-1)?.migrationId !== head.migrationId
  ) {
    throw new Error('cerudend_delta_no_retained_migration')
  }
  const source = cerudendDeltaSourceStore(store, target, moved, resumes?.manifest)
  const manifest =
    resumes?.manifest ??
    createCerudendMigrationManifest(source, target, {
      migrationId: options.migrationId,
      now: options.now,
      destinationEnvironmentId: environmentId
    })
  const current = collectCerudendMigrationSourceCatalog(store, target)
  return {
    sshTargetId: target.id,
    environmentId,
    added: catalogRows(manifest.payload),
    notReflected: notReflected(
      current,
      moved.map((cutover) => cutover.manifest.payload)
    ),
    blockers: collectUntransferredDependentBlockers(source, manifest),
    manifest,
    moved,
    head,
    resumes,
    source
  }
}

function catalogRows(catalog: CerudendMigrationCatalogPayload): CerudendDeltaMoveRow[] {
  return [
    ...catalog.repositories.map((row) => ({
      kind: 'repository' as const,
      id: row.id,
      label: row.displayName
    })),
    ...catalog.folderWorkspaces.map((row) => ({
      kind: 'folder-workspace' as const,
      id: row.id,
      label: row.name
    })),
    ...catalog.projectGroups.map((row) => ({
      kind: 'project-group' as const,
      id: row.id,
      label: row.name
    }))
  ]
}

/** Rows earlier migrations moved that an older build has since changed or removed. */
function notReflected(
  current: CerudendMigrationCatalogPayload,
  movedPayloads: readonly CerudendMigrationCatalogPayload[]
): CerudendDeltaMovePreview['notReflected'] {
  const latestMoved = new Map<string, { row: CerudendDeltaMoveRow; identity: string }>()
  for (const payload of movedPayloads) {
    for (const row of catalogRows(payload)) {
      latestMoved.set(`${row.kind}:${row.id}`, { row, identity: identityOf(payload, row) })
    }
  }
  const currentByKey = new Map(
    catalogRows(current).map((row) => [`${row.kind}:${row.id}`, identityOf(current, row)])
  )
  const edited: CerudendDeltaMoveRow[] = []
  const removed: CerudendDeltaMoveRow[] = []
  for (const [key, moved] of latestMoved) {
    const identity = currentByKey.get(key)
    if (identity === undefined) {
      removed.push(moved.row)
    } else if (identity !== moved.identity) {
      edited.push(moved.row)
    }
  }
  return { edited, removed }
}

function identityOf(catalog: CerudendMigrationCatalogPayload, row: CerudendDeltaMoveRow): string {
  switch (row.kind) {
    case 'repository': {
      const repo = catalog.repositories.find((entry) => entry.id === row.id)
      return `${repo?.path}\0${repo?.displayName}`
    }
    case 'folder-workspace': {
      const folder = catalog.folderWorkspaces.find((entry) => entry.id === row.id)
      return `${folder?.folderPath}\0${folder?.name}`
    }
    case 'project-group':
      return catalog.projectGroups.find((entry) => entry.id === row.id)?.name ?? ''
  }
}
