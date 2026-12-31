// Request shutdown without signaling; only kernel identity, owner change or PID absence proves exit.
import { setTimeout as delay } from 'node:timers/promises'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  CerudendManagedStopRequestSchema,
  cerudendManagedStopRequestKey,
  type CerudendManagedStopInstance,
  type CerudendManagedStopRequest,
  type CerudendManagedStopVerdict
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import {
  compareCerudendProcessIdentity,
  recordedCerudendProcessIncarnation,
  type CerudendProcessIdentityReaders,
  type CerudendRecordedIdentity
} from '../../instance-lock/cerudend-process-start-time'
import { getPsProcessIdentityAsync } from '../../../daemon/endpoint/identity/daemon-process-identity-query'
import {
  hasErrorCode,
  inspectProcessSignal
} from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { persistCerudendCompletedStopReceipt } from './cerudend-completed-stop-receipt'
import { readCerudendManagedStopDecision } from './cerudend-managed-stop-decision'
import { withdrawCerudendManagedStopRequest } from './cerudend-managed-stop-cancellation'
import {
  cerudendInstanceLockNames,
  cerudendManagedStopRequestPath,
  readCerudendInstanceLockNaming,
  readCerudendManagedStopRequest
} from './cerudend-managed-stop-request'
import {
  CERUDEND_STOP_COMPLETION_POLL_ATTEMPTS,
  CERUDEND_STOP_COMPLETION_POLL_MS
} from './cerudend-stop-deadlines'

type CerudendProcessProbe = (pid: number) => 'alive' | 'missing' | 'unverifiable'

export type CerudendManagedStopCompletionOptions = CerudendProcessIdentityReaders & {
  probeProcess?: CerudendProcessProbe
  sleep?: () => Promise<void>
  attempts?: number
  now?: () => Date
}

function defaultProbe(pid: number): ReturnType<CerudendProcessProbe> {
  const signal = inspectProcessSignal(pid)
  // EPERM proves some process holds the PID; it cannot prove ours exited.
  return signal === 'occupied' ? 'alive' : signal === 'missing' ? 'missing' : 'unverifiable'
}

async function observeInstance(
  instance: CerudendManagedStopInstance,
  recorded: CerudendRecordedIdentity,
  options: CerudendManagedStopCompletionOptions
): Promise<CerudendManagedStopVerdict> {
  const probe = (options.probeProcess ?? defaultProbe)(instance.pid)
  if (probe !== 'alive') {
    return probe === 'missing' ? 'exited' : 'unverifiable'
  }
  // macOS reads start time by forking setuid ps: run it async so polls never block this loop.
  // Linux procfs, Windows kernel reads and recorded incarnations stay with the sync readers.
  const startedAtMs =
    process.platform !== 'darwin' ||
    options.startedAtMs ||
    recordedCerudendProcessIncarnation(recorded)
      ? undefined
      : ((await getPsProcessIdentityAsync(instance.pid))?.startedAtMs ?? null)
  // Wall-clock drift alone cannot prove PID reuse.
  const identity = compareCerudendProcessIdentity(
    instance.pid,
    recorded,
    startedAtMs === undefined ? options : { ...options, startedAtMs: () => startedAtMs }
  )
  return identity === 'differs' ? 'exited' : identity === 'unproven' ? 'unverifiable' : 'live'
}

/** Recover incarnation data from the lock for older clients that omit it. */
function recordedIdentity(instance: CerudendManagedStopInstance): CerudendRecordedIdentity {
  if (recordedCerudendProcessIncarnation(instance)) {
    return instance
  }
  let record: CerudendRecordedIdentity | null = null
  try {
    record = readCerudendInstanceLockNaming(instance)
  } catch {
    return instance
  }
  if (!record) {
    return instance
  }
  return { ...instance, ...recordedCerudendProcessIncarnation(record), identity: record.identity }
}

export async function completeCerudendManagedStop(
  input: CerudendManagedStopRequest,
  options: CerudendManagedStopCompletionOptions = {}
): Promise<CerudendManagedStopVerdict> {
  const request = CerudendManagedStopRequestSchema.parse(input)
  const attempts = options.attempts ?? CERUDEND_STOP_COMPLETION_POLL_ATTEMPTS
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 240) {
    throw new Error('cerudend_managed_stop_invalid_attempts')
  }
  const completed = (): 'exited' => {
    persistCerudendCompletedStopReceipt(request, (options.now ?? (() => new Date()))())
    return 'exited'
  }
  const recorded = recordedIdentity(request.instance)
  let verdict = await observeInstance(request.instance, recorded, options)
  if (verdict !== 'live') {
    return verdict === 'exited' ? completed() : verdict
  }
  if (!lockStillNamesInstance(request.instance)) {
    // A live process that relinquished its lock is no longer ours to address.
    return 'unverifiable'
  }
  if (readCerudendManagedStopDecision(request) === 'canceled') {
    return 'live'
  }
  const requestPath = cerudendManagedStopRequestPath(request.instance)
  if (!existingRequestMatches(requestPath, request)) {
    return 'unverifiable'
  }
  if (!writeDurableSecureJsonFile(requestPath, request)) {
    throw new Error('cerudend_managed_stop_request_permissions_unconfirmed')
  }
  // A cancel between the first check and write had no request file to remove.
  if (readCerudendManagedStopDecision(request) === 'canceled') {
    withdrawCerudendManagedStopRequest(request)
    return 'live'
  }
  for (let attempt = 0; attempt < attempts; attempt++) {
    await (options.sleep ?? (() => delay(CERUDEND_STOP_COMPLETION_POLL_MS)))()
    verdict = await observeInstance(request.instance, recorded, options)
    if (verdict !== 'live') {
      return verdict === 'exited' ? completed() : verdict
    }
  }
  return 'live'
}

function lockStillNamesInstance(instance: CerudendManagedStopInstance): boolean {
  try {
    return cerudendInstanceLockNames(instance)
  } catch {
    return false
  }
}

function existingRequestMatches(path: string, request: CerudendManagedStopRequest): boolean {
  try {
    return (
      cerudendManagedStopRequestKey(readCerudendManagedStopRequest(path)) ===
      cerudendManagedStopRequestKey(request)
    )
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}
