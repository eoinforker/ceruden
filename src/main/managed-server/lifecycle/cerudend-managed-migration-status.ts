import {
  isRetainedCerudendMigrationSourceCutover,
  type CerudendMigrationSourceCutover
} from '../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import {
  getCerudendSshDeployment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { listCerudendMigrationSourceCutovers } from '../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'

type CerudendManagedPendingMigration = {
  migrationId: string
  environmentId: string
  name: string
  sshTargetId: string
  phase: CerudendMigrationSourceCutover['phase']
  startedAt: string
}

/** Unreadable journals must not look like absent migrations. */
export function listPendingManagedCerudendMigrations(
  userDataPath: string
): CerudendManagedPendingMigration[] {
  return (
    listCerudendMigrationSourceCutovers(userDataPath)
      // Committed/retained journals preserve downgrade recovery, not pending migration work.
      .filter(
        (cutover) =>
          cutover.phase !== 'source-retired' && !isRetainedCerudendMigrationSourceCutover(cutover)
      )
      .map((cutover) => ({
        migrationId: cutover.migrationId,
        environmentId: cutover.destinationEnvironmentId,
        name: cutover.destinationName,
        sshTargetId: cutover.sshTargetId,
        phase: cutover.phase,
        startedAt: cutover.startedAt
      }))
  )
}

export function findIncompleteManagedCerudendMigration(
  userDataPath: string,
  environmentId: string
): CerudendManagedPendingMigration | null {
  return (
    listPendingManagedCerudendMigrations(userDataPath).find(
      (migration) => migration.environmentId === environmentId
    ) ?? null
  )
}

export function environmentMatchesManagedCerudendCutover(
  environment: KnownRuntimeEnvironment,
  cutover: CerudendMigrationSourceCutover
): boolean {
  const deployment = getCerudendSshDeployment(environment)
  return (
    environment.id === cutover.destinationEnvironmentId &&
    environment.name === cutover.destinationName &&
    deployment?.sshTargetId === cutover.sshTargetId &&
    deployment.sshTargetGeneration === cutover.sshTargetGeneration
  )
}
