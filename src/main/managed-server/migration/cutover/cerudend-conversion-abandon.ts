/** Registered destinations must abort/prove empty, then unregister before fence release so later starts cannot reclaim the host. Never-registered destinations held nothing. */
import { removeManagedCerudendEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-cerudend-store'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { closeCerudendManagedTunnel } from '../../lifecycle/cerudend-managed-tunnel'
import {
  abortCerudendMigrationCutover,
  type CerudendMigrationAbortResult,
  type CerudendMigrationCutoverContext,
  type CerudendMigrationDestinationCatalog
} from './cerudend-migration-cutover-coordinator'
import { findCerudendMigrationSourceCutoverForTarget } from '../../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import {
  releaseCerudendMigrationFence,
  releaseUndeployedMigrationFence
} from '../../../ssh/migration-source/cerudend-migration-source-fence'

export async function abandonCerudendConversion(args: {
  userDataPath: string
  store: CerudendMigrationCutoverContext['store']
  claims: CerudendMigrationCutoverContext['claims']
  targetId: string
  destinationFor: (environment: KnownRuntimeEnvironment) => CerudendMigrationDestinationCatalog
}): Promise<CerudendMigrationAbortResult | 'none'> {
  const cutover = findCerudendMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Committed delta chains resolve only through the delta flow.
  if (!cutover || cutover.supersedesMigrationId) {
    return 'none'
  }
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  const environment = (await listEnvironments(args.userDataPath)).find(
    (entry) => entry.id === cutover.destinationEnvironmentId
  )
  if (!environment) {
    await releaseUndeployedMigrationFence({ ...args, isDestinationRegistered: isRegistered })
    return 'none'
  }
  const context = { ...args, destination: args.destinationFor(environment) }
  return abortCerudendMigrationCutover(context, cutover.migrationId, async (aborted) => {
    await closeCerudendManagedTunnel(environment.id).catch(() => undefined)
    await removeManagedCerudendEnvironment(args.userDataPath, environment.id)
    await releaseCerudendMigrationFence(context, aborted)
  })
}
