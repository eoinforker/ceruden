/** Adopt serving unrecorded cerudend under the activation fence only when lock, readiness and installed build identify the same process. Never kill it without census; launching another loses the instance lock. Normal update admission handles version changes. */
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import {
  parseCerudendInstanceLockRecord,
  type CerudendLockRecord
} from '../../cerudend/instance-lock/cerudend-instance-lock-record'
import { compareCerudendProcessIdentity } from '../../cerudend/instance-lock/cerudend-process-start-time'
import type { CerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-record'
import {
  readCerudendActivationRecord,
  writeCerudendActivationRecord
} from '../../managed-server/activation/cerudend-activation-record-store'
import { evaluateCerudendActivation } from '../../managed-server/activation/cerudend-activation-gate'
import { withCerudendActivationLock } from '../../managed-server/activation/cerudend-activation-lock'
import { sameCerudendActivationRecord } from '../../managed-server/activation/cerudend-activation-transaction'
import { readCerudendActivationTransaction } from '../../managed-server/activation/cerudend-activation-transaction-store'
import { readRemoteCerudendManagedStopTarget } from '../../managed-server/lifecycle/cerudend-managed-remote-stop'
import {
  cerudendSlotDir,
  resolveCerudendSlotIdentity,
  type CerudendSlotOptions
} from '../../managed-server/activation/cerudend-recovery-slot'
import { CERUDEND_PID_FILENAME } from '../../managed-server/install/cerudend-remote-host-support'
import {
  parseCerudendReadinessWaitOutput,
  readCerudendReadinessNowCommand
} from '../../managed-server/install/cerudend-remote-readiness-wait'
import { readBoundedCerudendRemoteRecord } from '../../managed-server/install/cerudend-remote-record-file'
import { execCerudendRemote } from '../../managed-server/install/cerudend-remote-runtime-control'
import {
  CERUDEND_INSTALL_MODEL,
  remoteInstallDirName,
  remoteInstallVersionDirRegex
} from '../../managed-server/install/remote-install-model'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readWslGuestIdentity,
  wslGuestCerudendIncarnation,
  type WslGuestIdentity
} from '../execution/wsl-guest-process-identity'
import type { WslCerudendInstanceLockRead } from './wsl-cerudend-connect-state-snapshot'

const LOCK_RECORD_MAX_BYTES = 64 * 1024
const UNRECORDED_CERUDEND_CODE = 'wsl_cerudend_unrecorded_instance_unverifiable'

export type WslCerudendAdoption =
  | { outcome: 'none' }
  | { outcome: 'adopted'; version: string; pid: number; record: CerudendActivationRecord }

export class WslCerudendUnrecordedInstanceError extends Error {
  readonly code = UNRECORDED_CERUDEND_CODE
  constructor(message: string) {
    super(message)
    this.name = 'WslCerudendUnrecordedInstanceError'
  }
}

type LockHolder = { pid: number; version: string }

async function readLiveLockHolder(
  slot: CerudendSlotOptions,
  preRead?: WslCerudendInstanceLockRead
): Promise<LockHolder | null> {
  const lockPath = joinRemotePath(slot.host, slot.userDataDir, CERUDEND_LOCK_FILE_NAME)
  const read =
    preRead ?? (await readBoundedCerudendRemoteRecord(slot, lockPath, LOCK_RECORD_MAX_BYTES))
  const lock = read.state === 'present' ? parseCerudendInstanceLockRecord(read.raw) : null
  // Desktop-role or malformed locks identify no cerudend to adopt.
  if (!lock || lock.role === 'desktop') {
    return null
  }
  // Adopt only proven-live holders; otherwise let the host's instance lock arbitrate launch.
  // The snapshot's identity counts only if it was read for this same pid.
  const known =
    preRead?.state === 'present' && preRead.holder?.pid === lock.pid ? preRead.holder.guest : null
  return (await lockHolderLiveness(slot, lock, known)) === 'live'
    ? { pid: lock.pid, version: lock.version }
    : null
}

type LockHolderLiveness = 'live' | 'unverifiable' | 'exited'

/** A PID is no identity after a distro restart reuses it: the lock's boot id and start ticks are. */
async function lockHolderLiveness(
  slot: CerudendSlotOptions,
  lock: CerudendLockRecord,
  known: WslGuestIdentity | null = null
): Promise<LockHolderLiveness> {
  const guest = known ?? (await readWslGuestIdentity(slot.conn, lock.pid))
  if (!guest) {
    return 'unverifiable'
  }
  const incarnation = wslGuestCerudendIncarnation(guest)
  // The guest answered, and no process has that PID.
  if (!incarnation) {
    return 'exited'
  }
  // Compare boot IDs case-insensitively because readers normalize them.
  const recorded = lock.bootId ? { ...lock, bootId: lock.bootId.toLowerCase() } : lock
  const verdict = compareCerudendProcessIdentity(lock.pid, recorded, {
    incarnation: () => incarnation,
    // Ignore wall-clock starts: guest clocks jump after host sleep.
    startedAtMs: () => null,
    platform: 'linux'
  })
  return verdict === 'matches' ? 'live' : verdict === 'differs' ? 'exited' : 'unverifiable'
}

async function readSlotPid(slot: CerudendSlotOptions, version: string): Promise<number | null> {
  const pidFile = joinRemotePath(slot.host, cerudendSlotDir(slot, version), CERUDEND_PID_FILENAME)
  const raw = await execCerudendRemote(slot, `cat ${quotePosixShell(pidFile)} 2>/dev/null || true`)
  const pid = Number.parseInt(raw.trim(), 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

/** The holder's slot must publish readiness for this pid, from the build installed there. */
async function proveHolderServesItsSlot(
  slot: CerudendSlotOptions,
  holder: LockHolder
): Promise<void> {
  const label = `An cerudend (pid ${holder.pid}, ${holder.version}) is running in this distro but is not the recorded one`
  const dirName = remoteInstallDirName(CERUDEND_INSTALL_MODEL, holder.version)
  if (!remoteInstallVersionDirRegex(CERUDEND_INSTALL_MODEL).test(dirName)) {
    throw new WslCerudendUnrecordedInstanceError(`${label}, and its version is not a slot name.`)
  }
  const target = await readRemoteCerudendManagedStopTarget(slot, holder.version)
  if (target.state !== 'ready' || target.context.instance.pid !== holder.pid) {
    throw new WslCerudendUnrecordedInstanceError(
      `${label}, and it cannot be identified: ${target.state === 'refused' ? target.reason : 'its readiness names another process.'}`
    )
  }
  const identity = await resolveCerudendSlotIdentity(slot, holder.version)
  const readiness = parseCerudendReadinessWaitOutput(
    slot.host,
    await execCerudendRemote(slot, readCerudendReadinessNowCommand(slot.host, identity.remoteDir))
  )
  const verdict = evaluateCerudendActivation(
    readiness.state === 'ready' ? readiness.readiness : null,
    {
      buildHash: identity.buildHash,
      fullVersion: identity.version
    }
  )
  if (verdict.decision === 'reject') {
    throw new WslCerudendUnrecordedInstanceError(`${label}, and ${verdict.reason}`)
  }
}

function adoptedRecord(
  record: CerudendActivationRecord,
  version: string,
  now: Date
): CerudendActivationRecord {
  if (record.active === version) {
    return record
  }
  const { activeAppVersion, previousAppVersion: _previousAppVersion, ...rest } = record
  return {
    ...rest,
    active: version,
    previous: record.active ?? record.previous,
    ...(record.active && activeAppVersion ? { previousAppVersion: activeAppVersion } : {}),
    activatedAt: now.toISOString(),
    // Prelaunch snapshot belongs to another activation; rollback must not restore it.
    snapshot: null
  }
}

/** Adopt lock owners missing from record/pid file only with proof; otherwise refuse rather than launch into an occupied instance lock. */
export async function adoptUnrecordedWslCerudend(
  slot: CerudendSlotOptions,
  record: CerudendActivationRecord,
  now: () => Date = () => new Date(),
  /** This connect's snapshot of the lock; the fenced re-check below always reads the host. */
  preReadLock?: WslCerudendInstanceLockRead
): Promise<WslCerudendAdoption> {
  const holder = await readLiveLockHolder(slot, preReadLock)
  if (!holder) {
    return { outcome: 'none' }
  }
  if (
    record.active === holder.version &&
    (await readSlotPid(slot, holder.version)) === holder.pid
  ) {
    return { outcome: 'none' }
  }
  await proveHolderServesItsSlot(slot, holder)
  return withCerudendActivationLock(
    slot,
    async () => {
      const current = await readCerudendActivationRecord(slot)
      if (!sameCerudendActivationRecord(current, record)) {
        throw new WslCerudendUnrecordedInstanceError(
          'The activation record changed while an unrecorded cerudend was being adopted. Retry.'
        )
      }
      if (await readCerudendActivationTransaction(slot)) {
        throw new WslCerudendUnrecordedInstanceError(
          'An interrupted activation is pending, so an unrecorded cerudend cannot be adopted yet.'
        )
      }
      const again = await readLiveLockHolder(slot)
      if (again?.pid !== holder.pid || again.version !== holder.version) {
        throw new WslCerudendUnrecordedInstanceError(
          'The unrecorded cerudend changed while it was being adopted. Retry.'
        )
      }
      const pidFile = joinRemotePath(
        slot.host,
        cerudendSlotDir(slot, holder.version),
        CERUDEND_PID_FILENAME
      )
      await execCerudendRemote(
        slot,
        `(umask 077 && printf '%s\\n' ${String(holder.pid)} > ${quotePosixShell(pidFile)})`
      )
      const next = adoptedRecord(current, holder.version, now())
      if (next !== current) {
        await writeCerudendActivationRecord(slot, next)
      }
      return {
        outcome: 'adopted' as const,
        version: holder.version,
        pid: holder.pid,
        record: next
      }
    },
    () => {
      throw new WslCerudendUnrecordedInstanceError(
        'Another Ceruden is changing this distro’s server, so an unrecorded cerudend cannot be adopted now.'
      )
    }
  )
}
