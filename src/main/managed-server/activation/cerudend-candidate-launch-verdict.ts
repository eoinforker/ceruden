import {
  evaluateCerudendActivation,
  type CerudendActivationVerdict
} from './cerudend-activation-gate'
import { cerudendActivationTransactionRoot } from './cerudend-activation-transaction'
import type { CerudendReadinessParse } from '../install/cerudend-remote-launch'
import {
  launchCerudendAndAwaitReadiness,
  type CerudendLaunchOwnership,
  type CerudendRemoteExecTarget
} from '../install/cerudend-remote-runtime-control'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'

type CandidateLaunchTarget = Parameters<typeof launchCerudendAndAwaitReadiness>[0] &
  CerudendRemoteExecTarget & {
    remoteHome: string
    nodePath: string
    userDataDir: string
    bindHost: string
    port: number
  }

/** Rethrow unconfirmed SSH cleanup: it provides no candidate evidence and must never mean rejection. */
export async function launchAndJudgeCerudendSlot(
  options: CandidateLaunchTarget,
  slot: { remoteInstallDir: string; fullVersion: string; buildHash: string }
): Promise<{
  verdict: CerudendActivationVerdict
  launchError: unknown
  launchOwnership: CerudendLaunchOwnership
  launchSpawnedPid: number | null
}> {
  let parsed: CerudendReadinessParse | null = null
  let launchError: unknown
  let launchOwnership: CerudendLaunchOwnership = 'blocked'
  let launchSpawnedPid: number | null = null
  try {
    const result = await launchCerudendAndAwaitReadiness(
      {
        ...options,
        onLaunchOwnership: (ownership, spawnedPid) => {
          launchOwnership = ownership
          launchSpawnedPid = spawnedPid ?? null
        }
      },
      {
        remoteInstallDir: slot.remoteInstallDir,
        nodePath: options.nodePath,
        fullVersion: slot.fullVersion,
        userDataDir: options.userDataDir,
        bindHost: options.bindHost,
        port: options.port,
        activationRoot: cerudendActivationTransactionRoot(options.host, options.remoteHome)
      }
    )
    parsed = result
    if (result.reusedIncumbent === true) {
      launchOwnership = 'reused'
      launchSpawnedPid = null
    }
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    launchError = error
  }
  const verdict = evaluateCerudendActivation(parsed?.state === 'ready' ? parsed.readiness : null, {
    buildHash: slot.buildHash,
    fullVersion: slot.fullVersion
  })
  return { verdict, launchError, launchOwnership, launchSpawnedPid }
}
