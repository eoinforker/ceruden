/** Only positive host evidence proves slot exit. Unanswered probes stay unverifiable and never authorize starting a second slot. */
import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudendActivationExpectation } from './cerudend-activation-gate'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { CERUDEND_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import { readRemoteCerudendBuildHash } from '../install/cerudend-remote-build-hash'
import {
  launchCerudendSlotAndAwaitReadiness,
  CerudendActiveReadinessError,
  CerudendLaunchReadinessError,
  probeActiveCerudendReadiness
} from './cerudend-active-readiness'
import {
  cerudendLivenessProbeCommand,
  cerudendLivenessProvenExited,
  parseCerudendLiveness,
  type CerudendLiveness
} from '../install/cerudend-remote-launch'
import {
  parseCerudendStopOutcome,
  stopCerudendCommand,
  type CerudendStopOutcome
} from '../install/cerudend-remote-process-control'
import {
  execCerudendRemote,
  type CerudendRemoteExecTarget
} from '../install/cerudend-remote-runtime-control'
import { cerudendActivationTransactionRoot } from './cerudend-activation-transaction'
import { heldDataRootOwnerFromCerudendLog } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-startup-failure'
import {
  initialCerudendActivationAdmissionCommand,
  parseInitialCerudendActivationAdmission,
  type CerudendInitialActivationAdmission
} from './cerudend-initial-activation-admission'

export const CERUDEND_SLOT_STOP_WAIT_SECONDS = 20

export type CerudendSlotOptions = CerudendRemoteExecTarget & {
  remoteHome: string
  /** Host Node for legacy slots only; a slot's own runtime marker wins. */
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  readinessTimeoutMs?: number
  sleep?: (ms: number) => Promise<void>
}

export type CerudendSlotIdentity = { version: string; remoteDir: string; buildHash: string }

function expectation(identity: CerudendSlotIdentity): CerudendActivationExpectation {
  return { buildHash: identity.buildHash, fullVersion: identity.version }
}

export function cerudendSlotDir(options: CerudendSlotOptions, version: string): string {
  return computeRemoteInstallDir(CERUDEND_INSTALL_MODEL, options.remoteHome, version)
}

/** Hash installed bytes so readiness must prove the same build. */
export async function resolveCerudendSlotIdentity(
  options: CerudendSlotOptions,
  version: string
): Promise<CerudendSlotIdentity> {
  const remoteDir = cerudendSlotDir(options, version)
  return { version, remoteDir, buildHash: await readRemoteCerudendBuildHash(options, remoteDir) }
}

export async function launchCerudendSlot(
  options: CerudendSlotOptions,
  identity: CerudendSlotIdentity
): Promise<ServeReadiness> {
  try {
    return await launchCerudendSlotAndAwaitReadiness(
      options,
      {
        remoteInstallDir: identity.remoteDir,
        nodePath: options.nodePath,
        fullVersion: identity.version,
        userDataDir: options.userDataDir,
        bindHost: options.bindHost,
        port: options.port,
        // Every SSH launch is client-managed, so every one may idle out and be woken on connect.
        activationRoot: cerudendActivationTransactionRoot(options.host, options.remoteHome)
      },
      expectation(identity)
    )
  } catch (error) {
    throw await withHeldDataRootCode(options, identity, error)
  }
}

/** Proves the slot serves, starting it only on proven exit. */
export async function ensureCerudendSlotServing(
  options: CerudendSlotOptions,
  identity: CerudendSlotIdentity
): Promise<ServeReadiness> {
  const liveness = parseCerudendLiveness(
    await execCerudendRemote(
      options,
      cerudendLivenessProbeCommand(options.host, identity.remoteDir)
    )
  )
  if (liveness === 'LIVE') {
    return probeActiveCerudendReadiness(
      { ...options, remoteInstallDir: identity.remoteDir },
      expectation(identity)
    )
  }
  if (!cerudendLivenessProvenExited(liveness)) {
    throw new CerudendActiveReadinessError(
      'unverifiable',
      `cerudend ${identity.version} process state is unverifiable.`
    )
  }
  return await launchCerudendSlot(options, identity)
}

/** cerudend refused the data root to a live owner that still holds it, so retrying cannot succeed. Usually one this app didn't start; an orphan of ours is stopped the same way. */
async function withHeldDataRootCode(
  options: CerudendSlotOptions,
  identity: CerudendSlotIdentity,
  error: unknown
): Promise<unknown> {
  if (!(error instanceof CerudendLaunchReadinessError)) {
    return error
  }
  const owner = heldDataRootOwnerFromCerudendLog(error.message)
  if (!owner) {
    return error
  }
  try {
    // cerudend.log is append-only, so the refusal may predate this launch; the owner it named must still be live
    // with the same start timestamp so a recycled decimal PID cannot be misattributed.
    const admission = await dataRootOwnerAdmission(options, identity.remoteDir)
    if (admission.decision !== 'defer' || admission.livePid !== owner.pid) {
      return error
    }
    if (owner.startedAt !== null && admission.liveStartedAt !== owner.startedAt) {
      return error
    }
    return new CerudendLaunchReadinessError(error.verdict, error.message, admission.code)
  } catch {
    return error
  }
}

/** `justLaunched` only for a slot this run started; otherwise the readiness PID must agree. */
export async function stopCerudendSlot(
  options: CerudendSlotOptions,
  remoteDir: string,
  justLaunched: boolean,
  expectedPid?: number
): Promise<CerudendStopOutcome> {
  return parseCerudendStopOutcome(
    await execCerudendRemote(
      options,
      stopCerudendCommand(
        options.host,
        remoteDir,
        justLaunched
          ? {
              waitSeconds: CERUDEND_SLOT_STOP_WAIT_SECONDS,
              justLaunched: true,
              nodePath: options.nodePath,
              ...(expectedPid !== undefined ? { expectedPid } : {})
            }
          : { waitSeconds: CERUDEND_SLOT_STOP_WAIT_SECONDS, nodePath: options.nodePath }
      )
    )
  )
}

type CerudendSlotQuiescence = 'exited' | 'other-slot-serving'

/** Prove candidate exit before replacing state and rule out another running slot, unless it already serves. Missing PID files prove nothing: SSH may drop after nohup but before $! is recorded, so inspect data-root ownership. */
export async function quiesceInterruptedCerudendSlot(
  options: CerudendSlotOptions,
  /** `null` when nothing was launched, so only `otherSlot` needs ruling out. */
  version: string | null,
  otherSlot: CerudendSlotIdentity | null
): Promise<CerudendSlotQuiescence> {
  const remoteDir = version === null ? null : cerudendSlotDir(options, version)
  const stopped =
    remoteDir === null ? 'already-exited' : await stopCerudendSlot(options, remoteDir, false)
  let exited = stopped === 'stopped' || stopped === 'already-exited'
  if ((stopped === 'unknown' || stopped === 'unconfirmed') && remoteDir !== null) {
    // No verified answer, e.g. the slot died before readiness; liveness decides.
    exited = cerudendLivenessProvenExited(await slotLiveness(options, remoteDir))
  }
  if (otherSlot) {
    const other = await slotLiveness(options, otherSlot.remoteDir)
    if (other === 'LIVE' && (exited || stopped === 'no-pid')) {
      // The serving slot holds the instance lock, so a PID-less launch cannot own the state.
      await probeActiveCerudendReadiness(
        { ...options, remoteInstallDir: otherSlot.remoteDir },
        expectation(otherSlot)
      )
      return 'other-slot-serving'
    }
    if (!cerudendLivenessProvenExited(other)) {
      throw new CerudendActiveReadinessError(
        'unverifiable',
        `cerudend ${version ?? 'candidate'} (${stopped}) and ${otherSlot.version} (${other}) cannot both be ` +
          'ruled out as owners of the shared state; it was not replaced.'
      )
    }
  }
  if (!exited && stopped === 'no-pid' && remoteDir !== null) {
    exited = (await dataRootOwnerAdmission(options, remoteDir)).decision === 'proceed'
  }
  if (!exited) {
    throw new CerudendActiveReadinessError(
      'unverifiable',
      `cerudend ${version ?? 'candidate'} could not be confirmed stopped (${stopped}); replacing its state would be unsafe.`
    )
  }
  return 'exited'
}

export async function dataRootOwnerAdmission(
  options: CerudendSlotOptions,
  remoteDir: string
): Promise<CerudendInitialActivationAdmission> {
  return parseInitialCerudendActivationAdmission(
    await execCerudendRemote(
      options,
      initialCerudendActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        remoteDir,
        options.nodePath
      )
    )
  )
}

/** A dead `.cerudend-pid` can name an older launcher's shell; the data-root owner records must be clear too. */
export async function slotProvenStopped(
  options: CerudendSlotOptions,
  remoteDir: string,
  /** Slots whose runtime may read the owner records when this slot's own runtime is what broke. */
  fallbackRuntimeDirs: readonly string[] = []
): Promise<boolean> {
  if (!cerudendLivenessProvenExited(await slotLiveness(options, remoteDir))) {
    return false
  }
  for (const dir of [remoteDir, ...fallbackRuntimeDirs]) {
    const output = await execCerudendRemote(
      options,
      initialCerudendActivationAdmissionCommand(
        options.host,
        options.userDataDir,
        dir,
        options.nodePath
      )
    ).catch((error: unknown) => {
      // A runtime that exits non-zero answered nothing; a dropped SSH command proves nothing either way.
      if (isUnconfirmedSshCommandTermination(error)) {
        throw error
      }
      return ''
    })
    // Any runtime reads the same owner records; only a silent one (it could not start) tries the next.
    if (/^(CLEAR|LIVE |UNVERIFIABLE )/mu.test(output)) {
      return parseInitialCerudendActivationAdmission(output).decision === 'proceed'
    }
  }
  return false
}

export async function slotLiveness(
  options: CerudendSlotOptions,
  remoteDir: string
): Promise<CerudendLiveness> {
  return parseCerudendLiveness(
    await execCerudendRemote(options, cerudendLivenessProbeCommand(options.host, remoteDir))
  )
}
