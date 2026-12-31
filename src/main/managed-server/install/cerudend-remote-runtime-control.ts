import { CERUDEND_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import {
  CERUDEND_LAUNCH_REUSED_MARKER,
  CERUDEND_LAUNCH_SPAWNED_MARKER
} from './cerudend-remote-pid-marker'
import {
  parseLaunchMarkerPid,
  parseReusedIncumbentPid,
  posixRepairVerifiedSlotPidCommand
} from './cerudend-runtime-metadata-parse'
import {
  cerudendLaunchCommand,
  parseCerudendReadinessOutput,
  type CerudendLaunchSpec,
  type CerudendReadinessParse
} from './cerudend-remote-launch'
import {
  hasWindowsCerudendLaunchReport,
  readWindowsCerudendLaunchReport,
  readWindowsCerudendSlotRuntime,
  readWindowsCerudendSlotEntry,
  windowsCerudendLaunchCommand,
  windowsCerudendLaunchRuntimeCommand
} from './cerudend-remote-launch-windows'
import {
  CERUDEND_READINESS_WAIT_MAX_SECONDS,
  cerudendLaunchExitedDuringWait,
  cerudendReadinessWaitCommand,
  parseCerudendReadinessWaitOutput
} from './cerudend-remote-readiness-wait'
import type { CerudendHostTransport } from './cerudend-host-transport'
import { cerudendLaunchBlockTracker } from '../activation/cerudend-launch-blocked'
import { readinessMatchesReusedIncumbent } from './cerudend-reused-incumbent-readiness'
import { isRemoteTransportRefusal } from './remote-install-transport'
import { prepareCerudendLaunchSshAuth } from './cerudend-ssh-auth-sock'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  execCommand,
  isSshCommandExitError,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import {
  currentCerudendFence,
  isCerudendFenceLost,
  CerudendFenceLostError,
  posixCerudendFenceGuard
} from '../activation/cerudend-activation-fence-scope'
import { cerudendWindowsHomeOpCommand } from './cerudend-remote-windows-node'
import { CERUDEND_WINDOWS_FENCE_ARG } from '../host-state/cerudend-windows-host-fence-ops'
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

// Pause even after early host answers to avoid a tight retry loop.
const READINESS_RETRY_PAUSE_MS = 1_000

export type CerudendRemoteExecTarget = {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  /** Locates the runtime store for host-record scripts; required on Windows, unused elsewhere. */
  remoteHome?: string
}

/** A held activation fence must still name this run before any host step. */
export async function execCerudendRemote(
  target: CerudendRemoteExecTarget,
  command: string,
  signal = target.signal,
  beforeDispatch?: () => void
): Promise<string> {
  const fence = currentCerudendFence()
  const run = (line: string): Promise<string> =>
    execCommand(target.conn, line, {
      wrapCommand: target.host.commandDialect !== 'powershell',
      signal
    })
  try {
    if (!fence) {
      beforeDispatch?.()
      return await run(command)
    }
    if (!isWindowsRemoteHost(target.host)) {
      beforeDispatch?.()
      return await run(`${posixCerudendFenceGuard(fence)} ${command}`)
    }
    // Host ops check ownership internally; other commands need a preceding check.
    if (!command.includes(CERUDEND_WINDOWS_FENCE_ARG) && target.remoteHome) {
      await run(cerudendWindowsHomeOpCommand(target.host, target.remoteHome, 'fence-check', []))
    }
    beforeDispatch?.()
    return await run(command)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    throw isCerudendFenceLost(error) ? new CerudendFenceLostError() : error
  }
}

/** Only confirmed failures use fallback; unconfirmed failures and lost fences propagate. */
export function execCerudendRemoteOr(
  target: CerudendRemoteExecTarget,
  command: string,
  fallback = ''
): Promise<string> {
  return execCerudendRemote(target, command).catch((error: unknown) => {
    if (isUnconfirmedSshCommandTermination(error) || error instanceof CerudendFenceLostError) {
      throw error
    }
    return fallback
  })
}

/** Recovery paths must finish even when the request that started them was cancelled. */
export function withoutAbortSignal<T extends { signal?: AbortSignal }>(
  options: T
): Omit<T, 'signal'> {
  const { signal: _signal, ...rest } = options
  return rest
}

/**
 * A readiness read that failed this way will fail the same way on every retry, so the wait ends.
 * A refused transport (a WSL no-boot connect whose distro stopped) starts nothing more; retrying
 * it until the startup deadline only holds up the user connect queued behind it.
 */
function endsReadinessWait(error: unknown): boolean {
  return (
    isRemoteTransportRefusal(error) ||
    isUnconfirmedSshCommandTermination(error) ||
    error instanceof CerudendFenceLostError
  )
}

export type CerudendLaunchOwnership = 'launched' | 'reused' | 'blocked'
export type CerudendLaunchReadinessResult = CerudendReadinessParse & { reusedIncumbent?: boolean }

export async function launchCerudendAndAwaitReadiness(
  target: CerudendRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
    onLaunchOwnership?: (ownership: CerudendLaunchOwnership, spawnedPid?: number | null) => void
  },
  spec: CerudendLaunchSpec
): Promise<CerudendLaunchReadinessResult> {
  let reusedIncumbent = false
  let reusedPid: number | null = null
  const launchBlocks = cerudendLaunchBlockTracker(target.conn, spec.activationRoot, target.host.os)
  if (isWindowsRemoteHost(target.host)) {
    const slotAnswer = await execCerudendRemote(
      target,
      windowsCerudendLaunchRuntimeCommand(target.host, spec.remoteInstallDir)
    )
    const slotRuntime = readWindowsCerudendSlotRuntime(slotAnswer)
    const slotEntry = readWindowsCerudendSlotEntry(slotAnswer, target.host, spec.remoteInstallDir)
    target.onLaunchOwnership?.('launched')
    readWindowsCerudendLaunchReport(
      await windowsLaunchReportOutput(
        target,
        windowsCerudendLaunchCommand(target.host, spec, slotRuntime, slotEntry)
      )
    )
  } else {
    const launchDetach = target.conn.cerudendLaunchDetach ?? 'nohup'
    const authSock = await prepareCerudendLaunchSshAuth(target, spec.userDataDir)
    const launchCommand = cerudendLaunchCommand(
      target.host,
      spec,
      launchDetach,
      (await target.conn.cerudendLaunchEnv?.({ fullVersion: spec.fullVersion })) ?? [],
      authSock.options
    )
    let launchOutput: string
    try {
      launchOutput = await execCerudendRemote(target, launchCommand)
    } catch (error) {
      if (
        isSshCommandExitError(error) &&
        error.stdout.split(/\r?\n/u).some((line) => line.trim() === CERUDEND_LAUNCH_SPAWNED_MARKER)
      ) {
        target.onLaunchOwnership?.(
          'launched',
          parseLaunchMarkerPid(error.stdout, CERUDEND_LAUNCH_SPAWNED_MARKER)
        )
      } else {
        await authSock.handleLaunchError(error, target)
      }
      throw launchBlocks.refusal(error)
    }
    const outputLines = launchOutput.split(/\r?\n/u).map((line) => line.trim())
    if (outputLines.includes(CERUDEND_LAUNCH_REUSED_MARKER)) {
      reusedIncumbent = true
      reusedPid = parseReusedIncumbentPid(launchOutput)
      target.onLaunchOwnership?.('reused')
    } else if (outputLines.includes(CERUDEND_LAUNCH_SPAWNED_MARKER)) {
      target.onLaunchOwnership?.(
        'launched',
        parseLaunchMarkerPid(launchOutput, CERUDEND_LAUNCH_SPAWNED_MARKER)
      )
    }
    await authSock.handleDeferred(outputLines, target, spec.userDataDir)
  }
  const deadline = Date.now() + (target.readinessTimeoutMs ?? CERUDEND_STARTUP_READINESS_TIMEOUT_MS)
  const sleep = target.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  let last = parseCerudendReadinessOutput('')
  let lastWaitError: unknown
  // Always read once, even if client scheduling outlasted the deadline.
  for (let first = true; first || Date.now() < deadline; first = false) {
    target.signal?.throwIfAborted()
    const waitSeconds = Math.min(
      CERUDEND_READINESS_WAIT_MAX_SECONDS,
      Math.ceil((deadline - Date.now()) / 1000)
    )
    let output: string
    try {
      output = await execCerudendRemote(
        target,
        cerudendReadinessWaitCommand(target.host, spec.remoteInstallDir, waitSeconds)
      )
    } catch (error) {
      if (endsReadinessWait(error)) {
        throw error
      }
      // Failed reads do not prove launch failure; stopping here could kill a healthy candidate.
      lastWaitError = error
      console.warn(`[cerudend] readiness wait failed; retrying: ${errorMessage(error)}`)
      await sleep(READINESS_RETRY_PAUSE_MS)
      continue
    }
    target.signal?.throwIfAborted()
    last = parseCerudendReadinessWaitOutput(target.host, output)
    if (last.state === 'ready' && reusedIncumbent) {
      let matched = false
      if (reusedPid !== null) {
        try {
          matched = await readinessMatchesReusedIncumbent(
            (command) => execCerudendRemote(target, command),
            { host: target.host, spec, pid: reusedPid },
            last.readiness
          )
        } catch (error) {
          if (endsReadinessWait(error)) {
            throw error
          }
          lastWaitError = error
          console.warn(
            `[cerudend] readiness metadata validation failed; retrying: ${errorMessage(error)}`
          )
          await sleep(READINESS_RETRY_PAUSE_MS)
          continue
        }
      }
      if (!matched) {
        last = { state: 'pending' }
      } else if (reusedPid !== null) {
        await execCerudendRemoteOr(
          target,
          posixRepairVerifiedSlotPidCommand({
            host: target.host,
            userDataDir: spec.userDataDir,
            remoteInstallDir: spec.remoteInstallDir,
            pid: reusedPid,
            runtimeId: last.readiness.runtimeId,
            legacyNodePath: spec.nodePath
          })
        )
      }
    }
    lastWaitError = undefined
    // An exited launch answers as the deadline would, so callers attach the same log tail.
    const launchExited = !reusedIncumbent && cerudendLaunchExitedDuringWait(target.host, output)
    if (last.state !== 'pending' || launchExited) {
      launchBlocks.settle(last.state)
      return reusedIncumbent ? { ...last, reusedIncumbent: true } : last
    }
    await sleep(READINESS_RETRY_PAUSE_MS)
  }
  if (lastWaitError !== undefined) {
    throw lastWaitError
  }
  return reusedIncumbent ? { ...last, reusedIncumbent: true } : last
}

/** The launcher writes its report before exiting nonzero, so a failed launch still names its cause. */
async function windowsLaunchReportOutput(
  target: CerudendRemoteExecTarget,
  command: string
): Promise<string> {
  try {
    return await execCerudendRemote(target, command)
  } catch (error) {
    // Without a report the command error carries the better diagnostic.
    if (isSshCommandExitError(error) && hasWindowsCerudendLaunchReport(error.stdout)) {
      return error.stdout
    }
    throw error
  }
}
