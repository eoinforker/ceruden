import type { CerudendActivationLockControl } from './cerudend-activation-lock'
import type { CerudendSnapshotVerdict } from './cerudend-activation-transaction'
import type { CerudendCandidateProcess } from './cerudend-foreground-candidate-process'
import { cerudendStopFreedTheHost } from '../install/cerudend-remote-process-control'
import {
  CERUDEND_LAUNCHER_FILENAME,
  CERUDEND_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import {
  CERUDEND_PID_FILENAME,
  POSIX_NO_SUCH_PROCESS_CASE,
  posixProcessArgsShellFunction
} from '../install/cerudend-remote-host-support'
import {
  cerudendLivenessProbeCommand,
  cerudendLivenessProvenExited,
  parseCerudendLiveness
} from '../install/cerudend-remote-launch'
import {
  posixSlotLivePidShellFunction,
  posixSlotServerArgsMatchShellFunction
} from '../install/cerudend-remote-pid-marker'
import {
  execCerudendRemote,
  withoutAbortSignal,
  type CerudendLaunchOwnership
} from '../install/cerudend-remote-runtime-control'
import {
  launchCerudendSlot,
  cerudendSlotDir,
  resolveCerudendSlotIdentity,
  slotProvenStopped,
  stopCerudendSlot,
  CERUDEND_SLOT_STOP_WAIT_SECONDS,
  type CerudendSlotIdentity,
  type CerudendSlotOptions
} from './cerudend-recovery-slot'
import {
  recoverCerudendIncumbent,
  type CerudendIncumbentRecoveryOptions
} from './cerudend-incumbent-recovery'
import { errorMessage } from '../../../shared/errors/error-message'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'

/** A stopped incumbent this update never relaunches needs no build hash; an unreadable one must not block it (#52171). */
export async function resolveTransactionIncumbent(
  options: CerudendSlotOptions,
  version: string,
  leaveStopped: boolean
): Promise<CerudendSlotIdentity | { unverified: string }> {
  try {
    return await resolveCerudendSlotIdentity(options, version)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return leaveStopped
      ? { version, remoteDir: cerudendSlotDir(options, version), buildHash: '' }
      : { unverified: errorMessage(error) }
  }
}

const LEFT_STOPPED = (version: string): string =>
  `cerudend ${version} was not running before this update and could not start, so it was left ` +
  'stopped. Ceruden will try the update again.'

/** Return null on proven exit; otherwise retain the fence when a delivered stop may still change the host. */
export async function stopTransactionIncumbent(
  options: CerudendSlotOptions,
  incumbent: CerudendSlotIdentity,
  lock: CerudendActivationLockControl,
  /** Called when the stop signalled a live process: that incumbent was serving and must be relaunched on rollback. */
  onSignalled?: () => void,
  /** The candidate slot, whose runtime can read owner records if the incumbent's broke. */
  candidateDir?: string
): Promise<{ reason: string; stopMayBeUnderway: boolean } | null> {
  const stopped = await stopCerudendSlot(options, incumbent.remoteDir, false)
  if (stopped === 'stopped') {
    onSignalled?.()
  }
  if (cerudendStopFreedTheHost(stopped)) {
    return null
  }
  // No stop was sent: a slot that died before readiness (or exec) has no PID to agree with (#52171).
  if (
    (stopped === 'unknown' || stopped === 'no-pid') &&
    (await slotProvenStopped(options, incumbent.remoteDir, candidateDir ? [candidateDir] : []))
  ) {
    return null
  }
  // Only a stop that may have been delivered can still change the host; otherwise nothing happened.
  const stopMayBeUnderway = stopped === 'still-running' || stopped === 'unconfirmed'
  if (stopMayBeUnderway) {
    lock.retain()
  }
  return {
    reason:
      `Could not verify that cerudend ${incumbent.version} exited within ` +
      `${CERUDEND_SLOT_STOP_WAIT_SECONDS}s (${stopped}).`,
    stopMayBeUnderway
  }
}

export async function restartAfterSnapshotFailure(
  options: CerudendSlotOptions,
  incumbent: CerudendSlotIdentity,
  lock: CerudendActivationLockControl,
  /** The incumbent was proven not running and could not start before this update (#52171). */
  leaveStopped = false
): Promise<string> {
  if (leaveStopped) {
    // Nothing changed the state and nothing ran before; relaunching a known-failing slot would only retain the fence.
    lock.recovered()
    return LEFT_STOPPED(incumbent.version)
  }
  try {
    await launchCerudendSlot(withoutAbortSignal(options), incumbent)
    lock.recovered()
    return `cerudend ${incumbent.version} was restarted and is serving again.`
  } catch (error) {
    lock.retain()
    return `restarting cerudend ${incumbent.version} failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Restore changed state and incumbent only after both slots prove exit; refusal retains the fence. */
export async function putTransactionIncumbentBack(
  options: CerudendIncumbentRecoveryOptions,
  lock: CerudendActivationLockControl,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: CerudendSlotIdentity | null
    restoreState: CerudendSnapshotVerdict | null
    launchedFromState?: CerudendSnapshotVerdict | null
    candidateProcess?: CerudendCandidateProcess
  },
  /** False when the caller saw only its own child exit: the slots are then probed again. */
  slotsProvenExited = true
): Promise<string | null> {
  try {
    const recovery = await recoverCerudendIncumbent(withoutAbortSignal(options), {
      ...input,
      slotsProvenExited
    })
    if (recovery.outcome === 'refused') {
      lock.retain()
      return recovery.reason
    }
    lock.recovered()
    return null
  } catch (error) {
    lock.retain()
    return `Restoring the previous version failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Stop the rejected candidate before safely restoring incumbent state. */
export async function restoreAfterRejectedCandidate(
  options: CerudendSlotOptions,
  lock: CerudendActivationLockControl,
  input: {
    launchedDir: string
    launchedVersion: string
    transactionStartedAt: string
    incumbent: CerudendSlotIdentity | null
    restoreState: CerudendSnapshotVerdict | null
    launchedFromState?: CerudendSnapshotVerdict | null
    /** See restartAfterSnapshotFailure: restore state, but do not relaunch an unstartable incumbent. */
    leaveIncumbentStopped?: boolean
    /** Distinguishes whether this attempt spawned, reused, or was blocked before spawning. */
    launchOwnership?: CerudendLaunchOwnership
    /** Spawned POSIX PID so rejection cleanup never stops a later launch in the same slot. */
    launchSpawnedPid?: number | null
  }
): Promise<string> {
  const { launchedDir, leaveIncumbentStopped, launchOwnership, launchSpawnedPid, ...restore } =
    input
  if (launchOwnership === 'reused') {
    lock.retain()
    return (
      `cerudend ${input.launchedVersion} was already running before this launch attempt, so it was ` +
      'not stopped and nothing was restored over state it may own. This host requires recovery.'
    )
  }
  const blockedProbeCommand = isWindowsRemoteHost(options.host)
    ? cerudendLivenessProbeCommand(options.host, launchedDir)
    : (() => {
        const lockDir = quotePosixShell(
          joinRemotePath(options.host, launchedDir, '.cerudend-launch.lock.d')
        )
        const launcher = quotePosixShell(
          joinRemotePath(options.host, launchedDir, CERUDEND_LAUNCHER_FILENAME)
        )
        const server = quotePosixShell(
          joinRemotePath(options.host, launchedDir, CERUDEND_SERVER_ENTRY_FILENAME)
        )
        const standalone = quotePosixShell(
          joinRemotePath(options.host, launchedDir, CERUDEND_STANDALONE_POSIX_EXECUTABLE)
        )
        const pidFile = quotePosixShell(
          joinRemotePath(options.host, launchedDir, CERUDEND_PID_FILENAME)
        )
        const slotDir = quotePosixShell(launchedDir)
        // Require a UID-scoped slot-wide scan (safe under hidepid=1, without a self-matching subshell) plus PID marker check.
        return (
          `if [ -e ${lockDir} ]; then echo UNKNOWN; exit 0; fi; ` +
          `cerudend_ldir=${slotDir}; cerudend_pid=${pidFile}; cerudend_launcher=${launcher}; cerudend_server=${server}; cerudend_standalone=${standalone}; cerudend_legacy_rt=${quotePosixShell(options.nodePath ?? '')}; ` +
          `${posixProcessArgsShellFunction()} ` +
          `cerudend_pid_state() { cerudend_pe=$(LC_ALL=C kill -0 "$1" 2>&1) || { case "$cerudend_pe" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 1;; *) return 2;; esac; }; cerudend_st=$(ps -o stat= -p "$1" 2>/dev/null) && [ -n "$cerudend_st" ] || cerudend_st=$(cat "/proc/$1/stat" 2>/dev/null) && cerudend_st=\${cerudend_st##*") "}; case "$cerudend_st" in Z*) return 1;; esac; return 0; }; ` +
          `${posixSlotServerArgsMatchShellFunction()} ${posixSlotLivePidShellFunction()} ` +
          'cerudend_slot_live_pid; case $? in 1) ;; 0) echo LIVE; exit 0 ;; *) echo UNKNOWN; exit 0 ;; esac; ' +
          'cerudend_bp=$(cat "$cerudend_pid" 2>/dev/null); ' +
          'case "$cerudend_bp" in "" | 0* | *[!0-9]* ) echo DEAD ;; * ) ' +
          'cerudend_pid_state "$cerudend_bp"; case $? in 1) echo DEAD ;; 0) cerudend_ma=$(cerudend_args "$cerudend_bp") && { cerudend_matches_args "$cerudend_ma" && echo LIVE || echo DEAD; } || echo UNKNOWN ;; *) echo UNKNOWN ;; esac ;; esac; ' +
          `if [ -e ${lockDir} ]; then echo UNKNOWN; fi`
        )
      })()
  const blockedSlotCleared = async (): Promise<string> => {
    const cleanOptions = withoutAbortSignal(options)
    const liveness = parseCerudendLiveness(
      await execCerudendRemote(cleanOptions, blockedProbeCommand)
    )
    if (!cerudendLivenessProvenExited(liveness)) {
      return liveness.toLowerCase()
    }
    const fallbackDirs = input.incumbent ? [input.incumbent.remoteDir] : []
    const cleared = await slotProvenStopped(cleanOptions, launchedDir, fallbackDirs)
    if (!cleared) {
      return 'data-root-held'
    }
    const finalLiveness = parseCerudendLiveness(
      await execCerudendRemote(cleanOptions, blockedProbeCommand)
    )
    return cerudendLivenessProvenExited(finalLiveness)
      ? 'already-exited'
      : finalLiveness.toLowerCase()
  }
  const canStopVerifiedCandidate =
    launchOwnership === 'launched' &&
    (isWindowsRemoteHost(options.host) || launchSpawnedPid != null)
  const rawStopped = !canStopVerifiedCandidate
    ? await blockedSlotCleared().catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
    : await stopCerudendSlot(
        withoutAbortSignal(options),
        launchedDir,
        true,
        launchSpawnedPid ?? undefined
      ).catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
  const stopped =
    canStopVerifiedCandidate &&
    (rawStopped === 'stopped' || rawStopped === 'no-pid' || rawStopped === 'already-exited')
      ? await blockedSlotCleared().catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
      : rawStopped
  if (stopped !== 'stopped' && stopped !== 'already-exited') {
    lock.retain()
    return (
      `cerudend ${input.launchedVersion} could not be confirmed stopped (${stopped}), so nothing ` +
      'was restored over state it may still own. This host requires recovery.'
    )
  }
  const failure = await putTransactionIncumbentBack(
    leaveIncumbentStopped ? { ...options, skipIncumbentLaunch: true } : options,
    lock,
    restore
  )
  return (
    failure ??
    (input.incumbent && leaveIncumbentStopped
      ? LEFT_STOPPED(input.incumbent.version)
      : input.incumbent
        ? `cerudend ${input.incumbent.version} was restarted and is serving again.`
        : 'No previous version was active, so this host is now serving nothing.')
  )
}
