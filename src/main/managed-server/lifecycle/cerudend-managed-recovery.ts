import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { CerudendManagedRecoveryResult } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { recoverInterruptedCerudendActivation } from '../activation/cerudend-activation-recovery'
import {
  managedCerudendSlot,
  resolveLinkedCerudendContext
} from './cerudend-managed-runtime-context'

import { refreshMaintainedCerudendPairing } from './cerudend-maintenance-pairing-refresh'
import type { LifecycleArgs } from './cerudend-managed-lifecycle'
import {
  withManagedCerudendLifecycle,
  followLaunchedServerPort
} from './cerudend-managed-lifecycle'

export async function recoverManagedCerudendEnvironment(
  userDataPath: string,
  args: LifecycleArgs & { acceptChangedState?: boolean }
): Promise<CerudendManagedRecoveryResult> {
  return await withManagedCerudendLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedCerudendContext(environment, deployment, args.signal)
      const result = await recoverInterruptedCerudendActivation({
        ...managedCerudendSlot(context, deployment.remotePort, args.signal),
        acceptChangedState: args.acceptChangedState === true
      })
      if (result.outcome !== 'recovered') {
        return result
      }
      const updated = result.readiness
        ? await refreshMaintainedCerudendPairing(userDataPath, environment.id, result.readiness)
        : environment
      if (result.activeVersion) {
        await followLaunchedServerPort(userDataPath, environment.id)
      }
      return {
        outcome: 'recovered',
        resolution: result.resolution,
        activeVersion: result.activeVersion,
        environment: redactRuntimeEnvironment(updated)
      }
    }
  )
}
