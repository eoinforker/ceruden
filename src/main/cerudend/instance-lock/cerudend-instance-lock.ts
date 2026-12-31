// Lock before profile load to prevent concurrent writers; terminal daemons own separate endpoints
// and deliberately survive runtime lock release and restart.
import { randomUUID } from 'node:crypto'
import { linkSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { hostname, userInfo } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import {
  compareCerudendProcessIdentity,
  readCerudendProcessIncarnation,
  readCerudendProcessName,
  readCerudendProcessStartedAtMs,
  type CerudendProcessIdentityVerdict,
  type CerudendProcessIncarnation
} from './cerudend-process-start-time'
import {
  assertCerudendDataRootIsPrivate,
  CerudendInstanceLockError,
  type CerudendDataRootPrivacyHooks
} from './cerudend-data-root-privacy'
import {
  hasErrorCode,
  isProcessAlive
} from '../../daemon/endpoint/identity/daemon-process-inspection'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import { cerudendDataRootIsOnLocalDisk } from './cerudend-data-root-locality'
import type { CerudendReclaimHintRuntime } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stale-lock-reclaim'
import { reclaimedUnexpectedExit } from '../host-lifecycle/cerudend-unexpected-exit'
import type { CerudendUnexpectedExit } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-unexpected-exit'
import {
  cerudendLockHolderLocality,
  cerudendLockHolderUnverifiableError
} from './cerudend-lock-holder-locality'
import {
  cerudendLockPeer,
  cerudendLockSelf,
  cerudendPeerIsLiveCloneMachine
} from './cerudend-lock-clone-machine'
import {
  MAX_CERUDEND_LOCK_BYTES,
  readBoundedLockFile,
  reclaimAndPublish,
  unlinkQuietly,
  type CerudendLockRecoveryOwner
} from './cerudend-instance-lock-reclaim'
import {
  describeLockHolder,
  parseCerudendInstanceLockRecord,
  type CerudendLockRecord
} from './cerudend-instance-lock-record'
import { holdCerudendInstanceLock, type CerudendInstanceLock } from './cerudend-instance-lock-hold'
import {
  cerudendLockHolderPidNamespaceEnded,
  pathIsOnRootDevice,
  type CerudendEndedPidNamespaceHooks
} from './cerudend-lock-ended-pid-namespace'

export const CERUDEND_LOCK_FILE_NAME = 'cerudend.lock'
// Allow old torn writes time to complete before treating garbled records as abandoned.
const GARBLED_LOCK_GRACE_MS = 10_000

export type CerudendInstanceLockHooks = CerudendDataRootPrivacyHooks &
  CerudendEndedPidNamespaceHooks & {
    identity?: () => string
    version?: () => string
    now?: () => Date
    /** EPERM still proves the process exists. */
    processIsAlive?: (pid: number) => boolean
    startedAtMs?: (pid: number) => number | null
    incarnation?: (pid: number) => CerudendProcessIncarnation | null
    ownerUid?: (pid: number) => number | null
    processName?: (pid: number) => string | null
    /** Only differs can reject a live PID’s identity. */
    holderIdentity?: (record: CerudendLockRecord) => CerudendProcessIdentityVerdict
    /** Desktop callers must first hold Electron’s single-instance lock to reclaim desktop records. */
    role?: 'cerudend' | 'desktop'
    /** Tighten and verify data-root permissions; defaults to on for the cerudend role only. */
    enforcePrivateDataRoot?: boolean
    machineIdentity?: () => string | null
    /** Establishes locality for legacy machine-less records. */
    dataRootIsOnLocalDisk?: (dataRoot: string) => boolean
    /** Explicit stale-reclaim confirmation permits judging otherwise unverifiable PIDs locally. */
    reclaimConfirmed?: (record: CerudendLockRecord, role: 'holder' | 'recovery-owner') => boolean
    reclaimHintRuntime?: CerudendReclaimHintRuntime | null
    bootStartedAtMs?: () => number | null
    /** Another process now holds the lock, so this one no longer has the data root to itself. */
    onExclusivityLost?: () => void
    /** Marks a pure-Node fast-window engine that yields cleanly when full Electron starts. */
    behindFastWindow?: boolean
  }

function defaultIdentity(): string {
  // POSIX names can repeat across containers; filesystem permissions enforce numeric UIDs.
  return process.platform === 'win32'
    ? (userInfo().username ?? 'unknown')
    : String(process.getuid?.() ?? 'unknown')
}

/** Reclaim dead holders only; preserve live or foreign-identity ownership. */
export function acquireCerudendInstanceLock(
  dataRoot: string,
  hooks: CerudendInstanceLockHooks = {}
): CerudendInstanceLock {
  const identity = (hooks.identity ?? defaultIdentity)()
  const isAlive = hooks.processIsAlive ?? isProcessAlive
  const readStartedAt = hooks.startedAtMs ?? readCerudendProcessStartedAtMs
  const readIncarnation = hooks.incarnation ?? readCerudendProcessIncarnation
  const holderIdentity =
    hooks.holderIdentity ??
    ((holder: CerudendLockRecord) =>
      compareCerudendProcessIdentity(holder.pid, holder, {
        startedAtMs: readStartedAt,
        incarnation: readIncarnation,
        ownerUid: hooks.ownerUid,
        platform: hooks.platform
      }))

  try {
    mkdirSync(dataRoot, { recursive: true, mode: 0o700 })
  } catch (error) {
    throw new CerudendInstanceLockError(
      'cerudend_data_root_unusable',
      `Cannot create the cerudend data root ${dataRoot}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  // Desktop profiles retain existing permissions; cerudend tightens its own roots.
  if (hooks.enforcePrivateDataRoot ?? (hooks.role ?? 'cerudend') === 'cerudend') {
    assertCerudendDataRootIsPrivate(dataRoot, hooks)
  }

  const lockPath = join(dataRoot, CERUDEND_LOCK_FILE_NAME)
  const machineIdentity = (hooks.machineIdentity ?? profileStateAccessMachineIdentity)()
  const record: CerudendLockRecord = {
    pid: process.pid,
    startedAtMs: readStartedAt(process.pid),
    ...readIncarnation(process.pid),
    identity,
    version: (hooks.version ?? (() => process.env.CERUDEN_VERSION ?? 'unknown'))(),
    acquiredAt: (hooks.now ?? (() => new Date()))().toISOString(),
    nonce: randomUUID(),
    role: hooks.role ?? 'cerudend',
    ...(machineIdentity ? { machineIdentity } : {}),
    host: hostname(),
    ...(hooks.behindFastWindow ? { behindFastWindow: true } : {})
  }
  const serialized = JSON.stringify(record)
  const platform = hooks.platform ?? process.platform
  const self = cerudendLockSelf(record, Date.parse(record.acquiredAt), hooks.bootStartedAtMs?.())

  // Stage then hard-link so canonical records are always complete and never overwrite a holder.
  const publishContents = (contents: string): boolean => {
    const staged = `${lockPath}.staged-${process.pid}-${randomUUID()}`
    try {
      writeFileSync(staged, contents, { flag: 'wx', mode: 0o600 })
      linkSync(staged, lockPath)
      return true
    } catch (error) {
      if (hasErrorCode(error, 'EEXIST')) {
        return false
      }
      throw new CerudendInstanceLockError(
        'cerudend_data_root_unusable',
        `Cannot write the cerudend instance lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      unlinkQuietly(staged)
    }
  }
  const publish = (): boolean => publishContents(serialized)

  const lockFor = (
    previousUnexpectedExit: CerudendUnexpectedExit | null = null,
    reclaimedContents?: string
  ): CerudendInstanceLock =>
    holdCerudendInstanceLock(lockPath, record, publish, {
      previousUnexpectedExit,
      restoreReclaimedRecord: reclaimedContents
        ? () => {
            try {
              publishContents(reclaimedContents)
            } catch {
              // Losing the notice is better than failing the caller's release.
            }
          }
        : undefined,
      onExclusivityLost: hooks.onExclusivityLost ?? (() => {})
    })
  if (publish()) {
    return lockFor()
  }

  const dataRootIsLocal = (): boolean =>
    (hooks.dataRootIsOnLocalDisk ?? cerudendDataRootIsOnLocalDisk)(dataRoot)
  const judgedHere = (holder: CerudendLockRecord, role: 'holder' | 'recovery-owner'): boolean => {
    const peer = cerudendLockPeer(holder, role === 'holder' ? lockPath : null)
    const locality = cerudendLockHolderLocality(peer, self, dataRootIsLocal, platform)
    return (
      locality === 'local' || (locality === 'unknown' && !!hooks.reclaimConfirmed?.(holder, role))
    )
  }
  // A WSL distro restarted on the same kernel leaves its old namespace's records behind.
  const namespaceEnded = (holder: CerudendLockRecord, role: 'holder' | 'recovery-owner'): boolean =>
    cerudendLockHolderPidNamespaceEnded(
      cerudendLockPeer(holder, role === 'holder' ? lockPath : null),
      self,
      dataRootIsLocal,
      platform,
      { dataRootOnRootDevice: () => pathIsOnRootDevice(dataRoot), ...hooks }
    )
  const recoveryOwner: CerudendLockRecoveryOwner = {
    record: serialized,
    exited: (ownerRecord) => {
      const owner = parseCerudendInstanceLockRecord(ownerRecord)
      return Boolean(
        owner &&
        owner.identity === identity &&
        ((judgedHere(owner, 'recovery-owner') &&
          (!isAlive(owner.pid) || holderIdentity(owner) === 'differs')) ||
          namespaceEnded(owner, 'recovery-owner'))
      )
    }
  }

  const existingContents = readBoundedLockFile(lockPath)
  if (existingContents === null) {
    // Unreadable records cannot prove their holder exited.
    throw new CerudendInstanceLockError(
      'cerudend_instance_lock_unreadable',
      `The cerudend instance lock at ${lockPath} is unreadable or larger than ` +
        `${MAX_CERUDEND_LOCK_BYTES} bytes. Refusing to reclaim it without proof that its holder ` +
        'has exited. Stop cerudend and remove the stale lock manually.'
    )
  }
  const existing = parseCerudendInstanceLockRecord(existingContents)
  if (!existing) {
    // Old torn writes become reclaimable only after the writer grace period.
    if (garbledLockIsAbandoned(lockPath)) {
      reclaimAndPublish(lockPath, dataRoot, existingContents, publish, recoveryOwner)
      return lockFor()
    }
    throw new CerudendInstanceLockError(
      'cerudend_instance_lock_held',
      `The cerudend instance lock at ${lockPath} is still being written by another process. Retry.`
    )
  }
  if (existing.identity !== identity) {
    throw new CerudendInstanceLockError(
      'cerudend_instance_lock_foreign_identity',
      `The cerudend data root ${dataRoot} is locked by identity ${existing.identity} (pid ` +
        `${existing.pid}); this process runs as ${identity}. Two identities sharing one data ` +
        'root corrupts it. Give each its own CERUDEN_USER_DATA.'
    )
  }
  const holder = cerudendLockPeer(existing, lockPath)
  if (namespaceEnded(existing, 'holder')) {
    reclaimAndPublish(lockPath, dataRoot, existingContents, publish, recoveryOwner)
    return lockFor(
      reclaimedUnexpectedExit(existing, record, self.bootStartedAtMs),
      existingContents
    )
  }
  if (!judgedHere(existing, 'holder')) {
    // Foreign/unverifiable PIDs prove neither absence nor reuse here.
    throw cerudendLockHolderUnverifiableError({
      holder: `${describeLockHolder(existing)} (pid ${existing.pid}, started ${existing.acquiredAt})`,
      foreign: cerudendLockHolderLocality(holder, self, dataRootIsLocal, platform) === 'foreign',
      ...(cerudendPeerIsLiveCloneMachine(holder, self, dataRootIsLocal, platform)
        ? { cloneMachine: { role: hooks.role ?? 'cerudend' } }
        : {}),
      dataRoot,
      lockPath,
      hintRuntime:
        hooks.reclaimHintRuntime !== undefined
          ? hooks.reclaimHintRuntime
          : hooks.role === 'desktop'
            ? null
            : { execPath: process.execPath, entry: process.argv[1] }
    })
  }
  // Electron’s already-held lock proves other desktop instances absent despite PID reuse.
  const staleDesktopRecord = hooks.role === 'desktop' && existing.role === 'desktop'
  const verdict = staleDesktopRecord || !isAlive(existing.pid) ? null : holderIdentity(existing)
  if (verdict === 'unproven' && !existing.bootId) {
    throw possiblyReusedPidError(lockPath, existing, hooks.processName ?? readCerudendProcessName)
  }
  if (verdict !== null && verdict !== 'differs') {
    throw new CerudendInstanceLockError(
      'cerudend_instance_lock_held',
      `${describeLockHolder(existing)} (pid ${existing.pid}, started ` +
        `${existing.acquiredAt || 'unknown'}) already owns the data root ${dataRoot}. Stop it ` +
        'before starting another, or use a different CERUDEN_USER_DATA.'
    )
  }
  reclaimAndPublish(lockPath, dataRoot, existingContents, publish, recoveryOwner)
  return lockFor(reclaimedUnexpectedExit(existing, record, self.bootStartedAtMs), existingContents)
}

function possiblyReusedPidError(
  lockPath: string,
  existing: CerudendLockRecord,
  processName: (pid: number) => string | null
): CerudendInstanceLockError {
  const name = processName(existing.pid)
  const holder = existing.role === 'desktop' ? 'the Ceruden desktop app' : 'cerudend'
  return new CerudendInstanceLockError(
    'cerudend_instance_lock_held',
    `The cerudend instance lock at ${lockPath} names pid ${existing.pid}, which is still running ` +
      `(as ${name ? `"${name}"` : 'an unknown program'}). This lock, written by ${holder} at ` +
      `${existing.acquiredAt}, does not record which boot it came from, so Ceruden cannot tell ` +
      `whether that process is still ${holder} or an unrelated program that reused the PID. ` +
      `If you are sure ${holder} is not running for this data root, delete ${lockPath} and ` +
      'try again, or use a different CERUDEN_USER_DATA.'
  )
}

function garbledLockIsAbandoned(lockPath: string): boolean {
  try {
    return Date.now() - statSync(lockPath).mtimeMs > GARBLED_LOCK_GRACE_MS
  } catch {
    return false
  }
}
