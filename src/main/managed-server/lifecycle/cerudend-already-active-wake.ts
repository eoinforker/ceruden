import { cerudendRecoveryRefusalError } from '../activation/cerudend-launch-blocked'
import {
  CerudendCrashLoopError,
  wakeManagedCerudendUnlessCrashLooping
} from './cerudend-managed-crash-loop'
import { wakeStoppedManagedCerudend } from './cerudend-managed-wake'
import type { CerudendSlotOptions } from '../activation/cerudend-recovery-slot'
import { refreshManagedCerudendSshAuthSock } from '../install/cerudend-ssh-auth-sock'

/** Already-active deploys launch nothing; wake that slot only on proven exit, including after reboot. Return whether it was started. */
export async function wakeAlreadyActiveCerudend(
  options: CerudendSlotOptions,
  /** SSH-managed hosts share the crash-loop brake with every other automatic wake. */
  managed?: { environmentId: string; hostLabel: string }
): Promise<boolean> {
  const wake = managed
    ? await wakeManagedCerudendUnlessCrashLooping(managed.environmentId, managed.hostLabel, options)
    : await wakeStoppedManagedCerudend(options)
  if (wake.outcome === 'crash-loop') {
    throw new CerudendCrashLoopError(wake.detail)
  }
  if (wake.outcome === 'recovery-refused') {
    throw cerudendRecoveryRefusalError(wake)
  }
  if (wake.outcome === 'serving') {
    await refreshManagedCerudendSshAuthSock({
      connection: options.conn,
      host: options.host,
      userDataDir: options.userDataDir,
      signal: options.signal
    })
  }
  return wake.outcome === 'started'
}
