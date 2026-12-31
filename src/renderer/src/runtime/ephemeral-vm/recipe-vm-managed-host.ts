import {
  isRuntimeOwnedSshTargetId,
  parseExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import {
  getManagedCerudendSshTargetId,
  type ManagedCerudendEnvironmentSummary
} from '../../../../shared/execution-host/managed-cerudend-execution-host'

/** The hidden SSH target of the recipe VM whose managed server is `hostId`, or null. */
export function getRecipeVmSshTargetForHost(
  environments: readonly ManagedCerudendEnvironmentSummary[],
  hostId: string | null | undefined
): string | null {
  const host = parseExecutionHostId(hostId)
  if (host?.kind !== 'runtime') {
    return null
  }
  const environment = environments.find((entry) => entry.id === host.environmentId)
  const targetId = environment ? getManagedCerudendSshTargetId(environment) : null
  return targetId && isRuntimeOwnedSshTargetId(targetId) ? targetId : null
}
