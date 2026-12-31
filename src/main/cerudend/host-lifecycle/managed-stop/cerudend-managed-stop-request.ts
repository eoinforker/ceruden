import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import {
  CERUDEND_MANAGED_STOP_REQUEST_MAX_BYTES,
  CERUDEND_MANAGED_STOP_REQUEST_PREFIX,
  CerudendManagedStopRequestSchema,
  type CerudendManagedStopContext,
  type CerudendManagedStopInstance,
  type CerudendManagedStopRequest
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import {
  readCerudendInstanceLockRecord,
  type CerudendLockRecord
} from '../../instance-lock/cerudend-instance-lock-record'

/** Nonce-scoped paths prevent requests from addressing a previous instance. */
export function cerudendManagedStopRequestPath(instance: CerudendManagedStopInstance): string {
  const digest = createHash('sha256').update(instance.nonce).digest('hex')
  return join(dirname(instance.lockPath), `${CERUDEND_MANAGED_STOP_REQUEST_PREFIX}.${digest}`)
}

export function readCerudendManagedStopRequest(path: string): CerudendManagedStopRequest {
  if (!lstatSync(path).isFile()) {
    throw new Error('cerudend_managed_stop_request_not_regular_file')
  }
  const { buffer } = readNodeFileSyncWithinLimit(path, CERUDEND_MANAGED_STOP_REQUEST_MAX_BYTES)
  return CerudendManagedStopRequestSchema.parse(JSON.parse(buffer.toString('utf8')))
}

function sameCerudendManagedStopInstance(
  left: CerudendManagedStopInstance,
  right: Pick<CerudendManagedStopInstance, 'pid' | 'startedAtMs' | 'nonce'>
): boolean {
  return (
    left.pid === right.pid && left.startedAtMs === right.startedAtMs && left.nonce === right.nonce
  )
}

export function cerudendInstanceLockNames(instance: CerudendManagedStopInstance): boolean {
  return readCerudendInstanceLockNaming(instance) !== null
}

export function readCerudendInstanceLockNaming(
  instance: CerudendManagedStopInstance
): CerudendLockRecord | null {
  if (!lstatSync(instance.lockPath).isFile()) {
    return null
  }
  const record = readCerudendInstanceLockRecord(instance.lockPath)
  return record !== null && sameCerudendManagedStopInstance(instance, record) ? record : null
}

export function validateCerudendManagedStopRequest(
  context: CerudendManagedStopContext,
  requestPath: string
): CerudendManagedStopRequest {
  const request = readCerudendManagedStopRequest(requestPath)
  if (
    request.version !== context.version ||
    request.runtimeId !== context.runtimeId ||
    // Windows clients and servers may use different separators for the same lock.
    resolve(request.instance.lockPath) !== resolve(context.instance.lockPath) ||
    !sameCerudendManagedStopInstance(request.instance, context.instance)
  ) {
    throw new Error('cerudend_managed_stop_request_identity_mismatch')
  }
  if (!cerudendInstanceLockNames(context.instance)) {
    throw new Error('cerudend_managed_stop_instance_lock_changed')
  }
  return request
}
