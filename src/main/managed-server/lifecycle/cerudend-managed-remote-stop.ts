// Readiness and instance-lock records must agree before the slot's own build requests a stop.
import { randomUUID } from 'node:crypto'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  selectCerudendSlotEntryCommand,
  selectCerudendSlotRuntimeCommand
} from '../install/cerudend-remote-runtime'
import { readWindowsCerudendSlotEntry } from '../install/cerudend-remote-launch-windows'
import {
  parseCerudendReadinessWaitOutput,
  readCerudendReadinessNowCommand
} from '../install/cerudend-remote-readiness-wait'
import { execCerudendRemote } from '../install/cerudend-remote-runtime-control'
import { readBoundedCerudendRemoteRecord } from '../install/cerudend-remote-record-file'
import { cerudendSlotDir, type CerudendSlotOptions } from '../activation/cerudend-recovery-slot'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  cerudendWindowsNodeCommandLine,
  cerudendWindowsSlotOpCommand,
  readCerudendWindowsEncodedAnswer
} from '../install/cerudend-remote-windows-node'
import { CERUDEND_WINDOWS_RUNTIME_MARKER } from '../host-state/cerudend-windows-host-script'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import { parseCerudendInstanceLockRecord } from '../../cerudend/instance-lock/cerudend-instance-lock-record'
import {
  CERUDEND_CANCEL_MANAGED_STOP_FLAG,
  CERUDEND_COMPLETE_MANAGED_STOP_FLAG,
  CERUDEND_MANAGED_STOP_REQUEST_FILE_FLAG,
  CERUDEND_STOP_REQUESTS_CAPABILITY,
  CerudendManagedStopCancellationSchema,
  CerudendManagedStopCompletionSchema,
  type CerudendManagedStopCancellation,
  type CerudendManagedStopCompletion,
  type CerudendManagedStopContext,
  type CerudendManagedStopRequest
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'

const LOCK_RECORD_MAX_BYTES = 64 * 1024

export class CerudendManagedStopDispatchExpiredError extends Error {
  constructor() {
    super('The admission fence went stale before the stop could be sent. Cerudend keeps serving.')
  }
}

export function createCerudendManagedStopRequest(
  context: CerudendManagedStopContext,
  transactionId: string,
  admissionDeadline?: number
): CerudendManagedStopRequest {
  const request = { ...context, transactionId, retireIdleDaemon: true as const }
  return admissionDeadline === undefined
    ? { ...request, schemaVersion: 1 }
    : { ...request, schemaVersion: 2, admissionDeadline }
}

export type CerudendManagedStopTarget =
  | { state: 'ready'; context: CerudendManagedStopContext; fencedManagedStop: boolean }
  | { state: 'refused'; verdict: 'unverifiable'; code: string; reason: string }

function refused(code: string, reason: string): CerudendManagedStopTarget {
  return { state: 'refused', verdict: 'unverifiable', code, reason }
}

export async function readRemoteCerudendManagedStopTarget(
  options: CerudendSlotOptions,
  version: string
): Promise<CerudendManagedStopTarget> {
  const slotDir = cerudendSlotDir(options, version)
  const readiness = parseCerudendReadinessWaitOutput(
    options.host,
    await execCerudendRemote(options, readCerudendReadinessNowCommand(options.host, slotDir))
  )
  if (readiness.state !== 'ready' || !readiness.readiness.health) {
    return refused(
      'cerudend_managed_stop_readiness_unverifiable',
      `cerudend ${version} has no readable readiness record, so the running instance is unknown.`
    )
  }
  const { health, runtimeId } = readiness.readiness
  if (health.stopRequests !== CERUDEND_STOP_REQUESTS_CAPABILITY) {
    return refused(
      'cerudend_managed_stop_unsupported',
      `cerudend ${version} predates managed stop requests; it can only be stopped by signal.`
    )
  }
  const lockPath = joinRemotePath(options.host, options.userDataDir, CERUDEND_LOCK_FILE_NAME)
  const lockRead = await readBoundedCerudendRemoteRecord(options, lockPath, LOCK_RECORD_MAX_BYTES)
  const lock = lockRead.state === 'present' ? parseCerudendInstanceLockRecord(lockRead.raw) : null
  if (!lock || lock.pid !== health.pid || !runtimeId) {
    return refused(
      'cerudend_managed_stop_instance_unverifiable',
      `The instance lock does not name the cerudend ${version} that published readiness.`
    )
  }
  return {
    state: 'ready',
    fencedManagedStop: health.fencedManagedStop === true,
    context: {
      version,
      runtimeId,
      instance: {
        pid: lock.pid,
        startedAtMs: lock.startedAtMs,
        // Newer slots use boot/start ticks to avoid wall-clock drift; older readers drop them.
        ...(lock.linuxStartTicks && lock.bootId
          ? { linuxStartTicks: lock.linuxStartTicks, bootId: lock.bootId }
          : {}),
        nonce: lock.nonce,
        lockPath
      }
    }
  }
}

export async function completeRemoteCerudendManagedStop(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest,
  stillFenced?: () => boolean
): Promise<CerudendManagedStopCompletion> {
  const beforeDispatch =
    stillFenced &&
    (() => {
      if (!stillFenced()) {
        throw new CerudendManagedStopDispatchExpiredError()
      }
    })
  return CerudendManagedStopCompletionSchema.parse(
    await runSlotCommand(options, request, CERUDEND_COMPLETE_MANAGED_STOP_FLAG, beforeDispatch)
  )
}

export async function cancelRemoteCerudendManagedStop(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest
): Promise<CerudendManagedStopCancellation> {
  return CerudendManagedStopCancellationSchema.parse(
    await runSlotCommand(options, request, CERUDEND_CANCEL_MANAGED_STOP_FLAG)
  )
}

// The slot's own build owns its stop-request format.
async function runSlotCommand(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<unknown> {
  const slotDir = cerudendSlotDir(options, request.version)
  const output = isWindowsRemoteHost(options.host)
    ? await runWindowsSlotCommand(options, slotDir, request, flag, beforeDispatch)
    : await execCerudendRemote(
        options,
        `${selectCerudendSlotRuntimeCommand(options.host, slotDir, options.nodePath)} && ` +
          `${selectCerudendSlotEntryCommand(options.host, slotDir)}; ` +
          `unset BUN_BE_BUN BUN_OPTIONS; ` +
          `"$cerudend_runtime" \${cerudend_entry:+"$cerudend_entry"} ${flag} ${quotePosixShell(JSON.stringify(request))}`,
        options.signal,
        beforeDispatch
      )
  const line = output
    .trim()
    .split('\n')
    .findLast((candidate) => candidate.trim().startsWith('{'))
  if (!line) {
    throw new Error('cerudend managed stop command returned no verifiable answer')
  }
  const parsed: unknown = JSON.parse(line)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('cerudend managed stop command returned no verifiable answer')
  }
  if (!('transactionId' in parsed) || parsed.transactionId !== request.transactionId) {
    throw new Error('cerudend managed stop command answered another transaction')
  }
  if (
    request.schemaVersion === 2 &&
    (!('schemaVersion' in parsed) ||
      parsed.schemaVersion !== 2 ||
      !('admissionDeadline' in parsed) ||
      parsed.admissionDeadline !== request.admissionDeadline)
  ) {
    throw new Error('cerudend managed stop command did not confirm the admission deadline')
  }
  if (
    request.schemaVersion === 2 &&
    flag === CERUDEND_CANCEL_MANAGED_STOP_FLAG &&
    (!('outcome' in parsed) || (parsed.outcome !== 'canceled' && parsed.outcome !== 'dispatched'))
  ) {
    throw new Error('cerudend managed stop command did not confirm the stop decision')
  }
  return parsed
}

// Stage JSON on Windows to avoid two command-line quoting layers.
async function runWindowsSlotCommand(
  options: CerudendSlotOptions,
  slotDir: string,
  request: CerudendManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<string> {
  const slotAnswer = await execCerudendRemote(
    options,
    cerudendWindowsSlotOpCommand(options.host, slotDir, 'slot-runtime', [slotDir])
  )
  const runtime = readCerudendWindowsEncodedAnswer(slotAnswer, CERUDEND_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this cerudend slot needs.')
  }
  const entry = readWindowsCerudendSlotEntry(slotAnswer, options.host, slotDir)
  const staged = joinRemotePath(
    options.host,
    slotDir,
    `.cerudend-stop-command-${randomUUID()}.json`
  )
  let removeStaged = true
  try {
    await options.conn.writeFile(staged, JSON.stringify(request), {
      hostPlatform: options.host,
      signal: options.signal
    })
    return await execCerudendRemote(
      options,
      cerudendWindowsNodeCommandLine(runtime, [
        ...(entry ? [entry] : []),
        flag,
        CERUDEND_MANAGED_STOP_REQUEST_FILE_FLAG,
        staged
      ]),
      options.signal,
      beforeDispatch
    )
  } catch (error) {
    // Unconfirmed commands may still be reading the staged request.
    removeStaged = !isUnconfirmedSshCommandTermination(error)
    throw error
  } finally {
    if (removeStaged) {
      await execCerudendRemote(
        options,
        cerudendWindowsSlotOpCommand(options.host, slotDir, 'remove-file', [staged])
      ).catch(() => {})
    }
  }
}
