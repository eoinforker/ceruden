/** Read-only export preflight: catalog rows and representable dormant state can migrate; ownership, live leases and untransferred dependencies block. */
import { isLiveSshPtyLease } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../persistence/loading-store/store'
import type {
  CerudendMigrationBlocker,
  CerudendMigrationPreflight
} from '../../../shared/cerudend-migration/cerudend-migration-preflight'
import {
  createCerudendMigrationManifest,
  type CerudendMigrationExportStore
} from '../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import {
  collectTargetCatalogBlockers,
  resolveCerudendPreflightTarget
} from './ssh-target-cerudend-claims'
import { collectUntransferredDependentBlockers } from './ssh-target-cerudend-dependents'
import {
  preservesCerudendMigrationBridgedPanes,
  type CerudendMigrationPaneLeasePredicate
} from '../migration-source/cerudend-migration-bridged-panes'

export type CerudendMigrationPreflightStore = CerudendMigrationExportStore &
  Pick<
    Store,
    'getSshTarget' | 'getSshRemotePtyLeases' | 'inspectCerudendMigrationUntransferredDependencies'
  >

/** `owner` passes the environment's own fence only when its migration journal is on disk. */
export function preflightCerudendMigrationExport(
  store: CerudendMigrationPreflightStore,
  targetId: string,
  owner?: { environmentId: string; recorded: boolean },
  /** COMPAT(legacy-relay-bridge): leases a bridged proof left running for the bridge. */
  bridgedPtyIds: readonly string[] = []
): CerudendMigrationPreflight {
  const resolved = resolveCerudendPreflightTarget(store, targetId, owner)
  if ('result' in resolved) {
    return resolved.result
  }
  const { target } = resolved
  const blockers: CerudendMigrationBlocker[] = [...collectTargetCatalogBlockers(store, target)]
  const terminalLeases = store
    .getSshRemotePtyLeases(targetId)
    .filter((lease) => isLiveSshPtyLease(lease) && !bridgedPtyIds.includes(lease.ptyId))
    .map(({ ptyId, worktreeId, tabId, leafId, state, updatedAt }) => ({
      ptyId,
      worktreeId,
      tabId,
      leafId,
      state,
      updatedAt
    }))
  if (terminalLeases.length > 0) {
    // A relay PTY cannot move to cerudend; its work must finish first.
    blockers.push({
      code: 'cerudend_migration_direct_ssh_terminal_leases',
      category: 'live-or-unverifiable',
      terminalLeases
    })
  }
  blockers.push(
    ...collectUntransferredDependentBlockers(store, createCerudendMigrationManifest(store, target))
  )
  return {
    targetId,
    targetLabel: target.label,
    claimable: !blockers.some(isBlockingCerudendMigrationBlocker),
    blockers
  }
}

/** Confirmed Move anyway can leave saved state, but desktop drafts that cannot be left still block. */
export function leaveBehindClearsCerudendMigrationBlockers(
  store: CerudendMigrationPreflightStore & Pick<Store, 'createCerudendMigrationLeaveBehindView'>,
  targetId: string,
  bridgedPtyIds: readonly string[] = [],
  isBridgedPaneLease?: CerudendMigrationPaneLeasePredicate
): boolean {
  const view = store.createCerudendMigrationLeaveBehindView(targetId)
  const preflight = preflightCerudendMigrationExport(
    {
      ...view,
      getSshTarget: (id) => store.getSshTarget(id),
      getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id)
    },
    targetId,
    undefined,
    bridgedPtyIds
  )
  const target = store.getSshTarget(targetId)
  return (
    preflight.claimable &&
    target !== undefined &&
    preservesCerudendMigrationBridgedPanes(
      createCerudendMigrationManifest(view, target).payload,
      store.getSshRemotePtyLeases(targetId),
      bridgedPtyIds,
      isBridgedPaneLease
    )
  )
}

/** Only saved state blocks: a confirmed "Move anyway" may leave it on this desktop. */
export function onlyLeavableCerudendMigrationBlockers(
  blockers: readonly CerudendMigrationBlocker[]
): boolean {
  const blocking = blockers.filter(isBlockingCerudendMigrationBlocker)
  return (
    blocking.length > 0 &&
    blocking.every((blocker) => blocker.code === 'cerudend_migration_dependent_state')
  )
}

export function isBlockingCerudendMigrationBlocker(blocker: CerudendMigrationBlocker): boolean {
  return (
    blocker.category !== 'drainable-static-state' &&
    blocker.code !== 'cerudend_migration_saved_port_forwards'
  )
}
