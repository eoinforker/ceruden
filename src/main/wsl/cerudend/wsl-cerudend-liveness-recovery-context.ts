/** What liveness recovery reaches for one supervised distro (see recoverWslCerudend). */
import type { WslCerudendConnection } from './wsl-cerudend-connection-types'
import type { WslCerudendConnectionStatus } from './wsl-cerudend-connection-status'
import { cancellableWait } from './wsl-cerudend-liveness-monitor'
import type { WslCerudendRecoveryContext } from './wsl-cerudend-liveness-recovery'
import {
  noteSupervisedLaunchRefusal,
  type Supervised,
  type WslCerudendLivenessDependencies,
  type WslCerudendTimer
} from './wsl-cerudend-liveness-state'

export function supervisedRecoveryContext(
  entry: Supervised,
  deps: WslCerudendLivenessDependencies,
  supervisor: {
    now: () => number
    schedule: (delayMs: number, task: () => void) => WslCerudendTimer
    publish: (status: WslCerudendConnectionStatus) => void
    arm: (connection: WslCerudendConnection) => Promise<void>
  }
): WslCerudendRecoveryContext {
  const generation = entry.generation
  // Recovery is never a user act: its reconnect re-checks the distro runs right before spawning.
  const { requireRunning } = deps
  return {
    distro: entry.distro,
    backoff: entry.backoff,
    now: supervisor.now,
    current: () => entry.generation === generation,
    wait: (delayMs) => cancellableWait(entry, supervisor.schedule, delayMs),
    publish: supervisor.publish,
    ensure: (options) =>
      deps.manager.ensure(entry.distro, { ...options, requireRunning }).catch((error: unknown) => {
        noteSupervisedLaunchRefusal(entry, error, generation)
        throw error
      }),
    collectCensus: deps.collectCensus,
    arm: supervisor.arm,
    readRunning: () => deps.readRunning({ distro: entry.distro })
  }
}
