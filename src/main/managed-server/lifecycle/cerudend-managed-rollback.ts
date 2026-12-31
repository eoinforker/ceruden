import {
  redactRuntimeEnvironment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'

import type { CerudendManagedRollbackResult } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { probeActiveCerudendReadiness } from '../activation/cerudend-active-readiness'
import { CURRENT_CERUDEND_DAEMON_PROTOCOL } from '../activation/cerudend-daemon-protocol-crossing'
import {
  managedCerudendInstallDir,
  managedCerudendSlot,
  resolveLinkedCerudendContext
} from './cerudend-managed-runtime-context'

import { readRemoteCerudendBuildHash } from '../install/cerudend-remote-build-hash'
import { rollbackCerudend } from '../install/cerudend-remote-rollback'
import { collectManagedTerminalCensus } from './cerudend-terminal-census-client'
import { updateTerminalCounts } from '../activation/cerudend-fenced-stop'
import { rollbackLiveChatRefusal } from './cerudend-rollback-admission'
import { findIncompleteManagedCerudendMigration } from './cerudend-managed-migration-status'
import { latestCerudendMigrationInto } from '../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-rollback-mark'
import { refreshMaintainedCerudendPairing } from './cerudend-maintenance-pairing-refresh'

import {
  type LifecycleArgs,
  withManagedCerudendLifecycle,
  followLaunchedServerPort
} from './cerudend-managed-lifecycle'

export async function rollbackManagedCerudendEnvironment(
  userDataPath: string,
  args: LifecycleArgs
): Promise<CerudendManagedRollbackResult> {
  return await withManagedCerudendLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedCerudendContext(environment, deployment, args.signal)
      const record = context.activationRecord
      const target = record.previous
      if (!target) {
        return {
          outcome: 'refused',
          code: 'cerudend_rollback_no_target',
          reason: 'This server has no previous version to roll back to.'
        }
      }
      const crossing = migrationRollbackRefusal(userDataPath, environment, record.activatedAt)
      if (crossing) {
        return crossing
      }
      const slot = managedCerudendSlot(context, deployment.remotePort, args.signal)
      const targetDir = managedCerudendInstallDir(context, target)
      const { countFirst, ...recount } = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(userDataPath, environment, record, undefined, options)
      )
      // Recount under lock before rollback stop; this initial census closes no admission.
      const census = await countFirst()
      const chats = rollbackLiveChatRefusal(census)
      if (chats) {
        return chats
      }
      // Require idle because this client cannot prove the older build's daemon protocol attaches to live terminals.
      if (census.liveSessions !== 0) {
        return {
          outcome: 'refused',
          code:
            census.liveSessions === null
              ? 'cerudend_rollback_census_unavailable'
              : 'cerudend_rollback_terminals_running',
          reason:
            census.liveSessions === null
              ? 'The server could not count its terminals and kept chats. Retry when it answers.'
              : 'Close any terminals or kept chats on this server before rolling it back.'
        }
      }
      const targetBuildHash = await readRemoteCerudendBuildHash(slot, targetDir)
      const result = await rollbackCerudend({
        ...slot,
        record,
        census,
        ...recount,
        targetBuildHash,
        targetDaemonProtocol: CURRENT_CERUDEND_DAEMON_PROTOCOL
      })
      if (result.outcome !== 'rolled-back') {
        return result
      }
      const readiness = await probeActiveCerudendReadiness(
        { ...slot, remoteInstallDir: targetDir },
        { buildHash: targetBuildHash, fullVersion: result.target }
      )
      const updated = await refreshMaintainedCerudendPairing(
        userDataPath,
        environment.id,
        readiness
      )
      await followLaunchedServerPort(userDataPath, environment.id)
      return {
        outcome: 'rolled-back',
        environment: redactRuntimeEnvironment(updated),
        activeVersion: result.target,
        discarded: result.discarded
      }
    }
  )
}

/** A post-activation migration is absent from the rollback snapshot; restoring it would discard imported state. */
function migrationRollbackRefusal(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  activatedAt: string | null
): CerudendManagedRollbackResult | null {
  if (findIncompleteManagedCerudendMigration(userDataPath, environment.id)) {
    return {
      outcome: 'refused',
      code: 'cerudend_rollback_migration_in_progress',
      reason: 'A migration into this server is still running. Finish it before rolling back.'
    }
  }
  const migratedAt = latestCerudendMigrationInto(userDataPath, environment)
  if (migratedAt && (activatedAt === null || Date.parse(activatedAt) < Date.parse(migratedAt))) {
    return {
      outcome: 'refused',
      code: 'cerudend_rollback_crosses_migration',
      reason:
        "The previous version's state predates the projects migrated onto this server; " +
        'rolling back would lose them. Deploy forward instead.'
    }
  }
  return null
}
