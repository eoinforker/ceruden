import type { CerudendMigrationManifest } from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'
import {
  CERUDEND_MIGRATION_DEPENDENCY_KINDS,
  type CerudendMigrationDependencyKind
} from '../../../../../shared/cerudend-migration/cerudend-migration-preflight'
import type { PersistedState } from '../../../../../shared/ceruden-profiles/persisted-state-types'
import type { TerminalScrollbackSnapshotStorage } from '../../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  inspectCerudendMigrationSourceSessions,
  type CerudendMigrationSourceSessionInspection
} from './cerudend-source-session-dependencies'
import {
  collectCerudendMigrationSourceDormantState,
  cerudendMigrationLeavesBehind
} from '../dormancy/cerudend-source-dormant-state'
import {
  createCerudendMigrationSourceScope,
  cerudendMigrationOwnerMatchesScope,
  cerudendMigrationPartitionScope,
  type CerudendMigrationSourceScope
} from '../catalog/cerudend-source-scope'
import { paneBelongsToTabs } from '../../../../../shared/workspace-session/workspace-session-pane-ownership'

export type CerudendMigrationSourceDependencyCensus = {
  totalCount: number
  counts: Record<CerudendMigrationDependencyKind, number>
  /** Blocker names and remedies where available. */
  names?: Partial<Record<CerudendMigrationDependencyKind, string[]>>
}

export function collectCerudendMigrationUntransferredDependencyCensus(
  state: PersistedState,
  manifest: CerudendMigrationManifest,
  storage?: TerminalScrollbackSnapshotStorage
): CerudendMigrationSourceDependencyCensus {
  const scope = createCerudendMigrationSourceScope({
    source: manifest.source,
    catalog: manifest.payload,
    repos: state.repos
  })
  const sessions = inspectCerudendMigrationSourceSessions(state, {
    hostId: scope.hostId,
    ownerMatches: (ownerKey, partitionHostId) =>
      cerudendMigrationOwnerMatchesScope(
        ownerKey,
        cerudendMigrationPartitionScope(scope, partitionHostId)
      )
  })
  const dormant = collectCerudendMigrationSourceDormantState(
    state,
    manifest.source,
    manifest.payload,
    storage,
    manifest.destinationEnvironmentId
  )
  const counts: Record<CerudendMigrationDependencyKind, number> = {
    ...dormant.blockedCounts,
    'terminal-lease': state.sshRemotePtyLeases.filter(
      (lease) => lease.targetId === scope.targetId && lease.state !== 'terminated'
    ).length,
    // Retained recoveries can stay behind; the terminal gate still requires exit.
    'terminal-recovery': cerudendMigrationLeavesBehind(state, scope.targetId)
      ? 0
      : countTerminalRecoveryState(state, scope, sessions)
  }
  return {
    counts,
    totalCount: CERUDEND_MIGRATION_DEPENDENCY_KINDS.reduce(
      (total, kind) => total + counts[kind],
      0
    ),
    names: {
      ...(dormant.blockedSessionItems.length > 0
        ? { 'workspace-session': dormant.blockedSessionItems }
        : {}),
      ...(dormant.runningAutomationItems.length > 0
        ? { 'automation-run': dormant.runningAutomationItems }
        : {})
    }
  }
}

// The terminal gate proves recovery leases exited; hook aliases add no independent terminal ownership.
function countTerminalRecoveryState(
  state: PersistedState,
  scope: CerudendMigrationSourceScope,
  sessions: CerudendMigrationSourceSessionInspection
): number {
  return state.migrationUnsupportedPtyEntries.filter(
    (entry) =>
      cerudendMigrationOwnerMatchesScope(entry.worktreeId, scope) ||
      (entry.tabId ? sessions.tabIds.has(entry.tabId) : false) ||
      sessions.ptyIds.has(entry.ptyId) ||
      (entry.paneKey ? paneBelongsToTabs(entry.paneKey, sessions.tabIds) : false)
  ).length
}
