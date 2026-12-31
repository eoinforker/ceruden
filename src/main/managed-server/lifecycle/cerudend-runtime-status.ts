import type { CerudendManagedRuntimeStatus } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import type { CerudendActivationTransaction } from '../activation/cerudend-activation-transaction'
import { readCerudendActivationTransaction } from '../activation/cerudend-activation-transaction-store'
import {
  requireManagedCerudendEnvironment,
  resolveLinkedCerudendContext
} from './cerudend-managed-runtime-context'
import { currentManagedCerudendUpdateDeferral } from './cerudend-managed-update-deferrals'
import { findIncompleteManagedCerudendMigration } from './cerudend-managed-migration-status'
import { collectManagedTerminalCensus } from './cerudend-terminal-census-client'
import { UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { bundledManagedCerudendVersion } from './cerudend-managed-auto-update'
import { availableManagedCerudendUpdate } from './cerudend-managed-update-decision'

/** Read host records without repairing them. */
export async function getManagedCerudendRuntimeStatus(
  userDataPath: string,
  selector: string,
  signal?: AbortSignal,
  options: { terminalCensus?: boolean } = {}
): Promise<CerudendManagedRuntimeStatus> {
  const { environment, deployment } = await requireManagedCerudendEnvironment(
    userDataPath,
    selector
  )
  const { status, record, serverTarget } = await runTargetLifecycle(
    deployment.sshTargetId,
    async () => {
      const context = await resolveLinkedCerudendContext(environment, deployment, signal)
      const record = context.activationRecord
      const transaction = await readCerudendActivationTransaction({
        conn: context.connection,
        host: context.host,
        remoteHome: context.remoteHome,
        signal
      })
      const status: CerudendManagedRuntimeStatus = {
        environmentId: environment.id,
        sshTargetId: context.target.id,
        activeVersion: record.active,
        activeAppVersion: record.active ? (record.activeAppVersion ?? null) : null,
        previousVersion: record.previous,
        activatedAt: record.activatedAt,
        rollbackAvailable: Boolean(record.previous && record.snapshot),
        recovery: transaction ? managedRecoveryStatus(transaction) : null,
        terminals:
          options.terminalCensus === false
            ? UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
            : await collectManagedTerminalCensus(userDataPath, environment, record),
        migration: migrationStatus(userDataPath, environment.id),
        deferredUpdate: currentManagedCerudendUpdateDeferral(environment.id, record)
      }
      return { status, record, serverTarget: context.serverTarget }
    }
  )
  // Outside the host queue: hashing the local template must not hold up host actions.
  // A local template fault hides only the offer, never the host's status.
  const candidateVersion = await bundledManagedCerudendVersion(serverTarget).catch(() => null)
  return {
    ...status,
    availableUpdate: availableManagedCerudendUpdate({
      record,
      candidateVersion,
      appVersion: getAppEnvironment().getVersion(),
      deferredCandidateVersion: status.deferredUpdate?.candidateVersion ?? null
    })
  }
}

function managedRecoveryStatus(
  transaction: CerudendActivationTransaction
): NonNullable<CerudendManagedRuntimeStatus['recovery']> {
  switch (transaction.operation) {
    case 'activate':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.candidateVersion,
        startedAt: transaction.startedAt
      }
    case 'rollback':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.targetVersion,
        startedAt: transaction.startedAt
      }
    case 'decommission':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.activeVersion,
        startedAt: transaction.startedAt
      }
  }
}

function migrationStatus(
  userDataPath: string,
  environmentId: string
): CerudendManagedRuntimeStatus['migration'] {
  const migration = findIncompleteManagedCerudendMigration(userDataPath, environmentId)
  return migration
    ? { migrationId: migration.migrationId, phase: migration.phase, startedAt: migration.startedAt }
    : null
}
