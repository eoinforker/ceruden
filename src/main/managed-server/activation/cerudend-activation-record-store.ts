// Unreadable activation records must fail closed; treating them as absent could overwrite a live install and its rollback target.
import type { CerudendHostTransport } from '../install/cerudend-host-transport'
import { RELAY_REMOTE_DIR } from '../install/remote-install-root'
import {
  CERUDEND_ACTIVATION_FILENAME,
  emptyCerudendActivationRecord,
  parseCerudendActivationRecord,
  parseCerudendActivationRecordStrict,
  serializeCerudendActivationRecord,
  type CerudendActivationReadResult,
  type CerudendActivationRecord
} from './cerudend-activation-record'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readBoundedCerudendRemoteRecord,
  writeAtomicCerudendRemoteRecord
} from '../install/cerudend-remote-record-file'

const CERUDEND_ACTIVATION_RECORD_MAX_BYTES = 64 * 1024

type ActivationRecordTarget = {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  signal?: AbortSignal
}

export function cerudendActivationPath(host: RemoteHostPlatform, remoteHome: string): string {
  return joinRemotePath(host, remoteHome, RELAY_REMOTE_DIR, CERUDEND_ACTIVATION_FILENAME)
}

async function readActivationRecordState(
  options: ActivationRecordTarget
): Promise<CerudendActivationReadResult> {
  const read = await readBoundedCerudendRemoteRecord(
    options,
    cerudendActivationPath(options.host, options.remoteHome),
    CERUDEND_ACTIVATION_RECORD_MAX_BYTES
  )
  return read.state === 'absent' ? read : parseCerudendActivationRecord(read.raw)
}

export async function readCerudendActivationRecord(
  options: ActivationRecordTarget
): Promise<CerudendActivationRecord> {
  const parsed = await readActivationRecordState(options)
  if (parsed.state === 'ok') {
    return parsed.record
  }
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's cerudend activation record: ${parsed.reason}`)
  }
  return emptyCerudendActivationRecord()
}

/** For a supervisor boot: only a missing file or an explicit null means nothing is active. */
export async function readCerudendActivationRecordStrict(
  options: ActivationRecordTarget
): Promise<CerudendActivationRecord> {
  const path = cerudendActivationPath(options.host, options.remoteHome)
  const read = await readBoundedCerudendRemoteRecord(
    options,
    path,
    CERUDEND_ACTIVATION_RECORD_MAX_BYTES
  )
  if (read.state === 'absent') {
    return emptyCerudendActivationRecord()
  }
  const parsed = parseCerudendActivationRecordStrict(read.raw)
  if (parsed.state !== 'ok') {
    throw new Error(
      `The activation record at ${path} is malformed (${parsed.state === 'absent' ? 'empty' : parsed.reason}).`
    )
  }
  return parsed.record
}

/** Refuse replacement of unreadable records, including schemas written by newer clients. */
export async function writeCerudendActivationRecord(
  options: ActivationRecordTarget,
  record: CerudendActivationRecord
): Promise<void> {
  const existing = await readActivationRecordState(options)
  if (existing.state === 'unreadable') {
    throw new Error(
      `Refusing to overwrite this host's cerudend activation record: ${existing.reason}`
    )
  }
  await writeAtomicCerudendRemoteRecord(
    options,
    cerudendActivationPath(options.host, options.remoteHome),
    serializeCerudendActivationRecord(record)
  )
}
