// Consume clean idle-stop evidence once; discard failed stops so later crashes cannot inherit it.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  CERUDEND_IDLE_STOP_RECORD_FILENAME,
  CerudendIdleStopRecordSchema,
  type CerudendIdleStopRecord
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-idle-exit'
import type { CerudendIdleExitEvidence } from './cerudend-idle-exit-monitor'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

const RECORD_MAX_BYTES = 16 * 1024

export function cerudendIdleStopRecordPath(userDataPath: string): string {
  return join(userDataPath, CERUDEND_IDLE_STOP_RECORD_FILENAME)
}

export function writeCerudendIdleStopRecord(
  userDataPath: string,
  evidence: CerudendIdleExitEvidence,
  version: string
): void {
  const record: CerudendIdleStopRecord = {
    schemaVersion: 1,
    kind: 'cerudend_idle_stop',
    pid: process.pid,
    version,
    quietSince: new Date(evidence.quietSince).toISOString(),
    stoppedAt: new Date(evidence.stoppedAt).toISOString(),
    idleTimeoutMs: evidence.timeoutMs
  }
  if (!writeDurableSecureJsonFile(cerudendIdleStopRecordPath(userDataPath), record)) {
    throw new Error('cerudend_idle_stop_record_permissions_unconfirmed')
  }
}

export function consumeCerudendIdleStopRecord(userDataPath: string): CerudendIdleStopRecord | null {
  const path = cerudendIdleStopRecordPath(userDataPath)
  let record: CerudendIdleStopRecord | null = null
  try {
    const raw = readNodeFileSyncWithinLimit(path, RECORD_MAX_BYTES).buffer.toString('utf8')
    record = CerudendIdleStopRecordSchema.parse(JSON.parse(raw))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    console.error('[cerudend] ignoring an unreadable idle-stop record:', error)
  }
  rmSync(path, { force: true })
  return record
}

export function discardCerudendIdleStopRecord(userDataPath: string): void {
  rmSync(cerudendIdleStopRecordPath(userDataPath), { force: true })
}
