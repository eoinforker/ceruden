/** Chooses what a supervised standalone server boots. A committed slot never falls through to the base tarball unproven. */
import { join } from 'node:path'
import {
  compareAppVersions,
  isValidAppVersion
} from '../../../../shared/app-lifecycle/identity/app-version'
import type { ServeRuntimeSelection } from '../../../../shared/remote-runtime/serve-supervisor/cerudend-local-serve-selection'
import {
  CERUDEND_STANDALONE_TARBALL_CORE_ARTIFACTS,
  CERUDEND_TARBALL_CORE_ARTIFACTS
} from '../../../../shared/remote-runtime/serve-supervisor/cerudend-supervised-update-handoff'
import type { CerudendActivationRecord } from '../../../../main/managed-server/activation/cerudend-activation-record'
import type { CerudendHostTransport } from '../../../../main/managed-server/install/cerudend-host-transport'
import {
  computeRemoteInstallDir,
  isRemoteInstallComplete,
  CERUDEND_INSTALL_MODEL,
  readCerudendActivationRecordStrict,
  readRemoteCerudendBuildHash,
  recoverInterruptedCerudendActivation,
  rollBackUnchangedCerudendActivation
} from '../../../../main/managed-server/cerudend-serve-update-runtime'
import type { RemoteHostPlatform } from '../../../../main/ssh/remote-host/ssh-remote-platform'
import { errorMessage } from '../../../../shared/errors/error-message'
import { isFile, resolveCerudendSlotRuntime } from './serve-cerudend-pinned-runtime'
import { readBootBase, type SupervisedCerudendBase } from './serve-cerudend-supervised-base'
import {
  rememberSupervisorFenceTokens,
  supervisedCerudendRecoveryOptions,
  supervisedCerudendSlotOptions
} from './serve-cerudend-recovery-options'

export type ResolvedActiveCerudendSlot = Extract<ServeRuntimeSelection, { kind: 'cerudend' }> & {
  slotDir: string
  nodeSha256: string | null
  appVersion: string
}

export type SupervisedCerudendBootBlocked = {
  kind: 'blocked'
  code: string
  /** The slot the record names as active, when one could be read. */
  slot: string | null
  /** Another run or a later attempt may clear it; otherwise an operator must. */
  retry: boolean
  diagnostic: string
}

export type SupervisedCerudendBoot =
  | {
      kind: 'base'
      reason:
        | 'not-node-tarball'
        | 'standalone-bun'
        | 'no-active-slot'
        | 'newer-base'
        | 'rolled-back'
    }
  | { kind: 'active'; slot: ResolvedActiveCerudendSlot }
  | SupervisedCerudendBootBlocked

type BootOptions = {
  appRoot: string
  userDataPath: string
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  log?: (line: string) => void
}

/** Null names what is missing through `onMissing`; a slot is usable only with its executable runtime. */
async function resolveSlot(
  options: BootOptions,
  version: string,
  appVersion: string,
  onMissing: (what: string) => void
): Promise<ResolvedActiveCerudendSlot | null> {
  const slotDir = computeRemoteInstallDir(CERUDEND_INSTALL_MODEL, options.userDataPath, version)
  const resolved = await resolveCerudendSlotRuntime(options, slotDir)
  if (!resolved) {
    onMissing('its runtime executable')
    return null
  }
  const required = resolved.isStandalone
    ? CERUDEND_STANDALONE_TARBALL_CORE_ARTIFACTS
    : CERUDEND_TARBALL_CORE_ARTIFACTS
  const complete = await isRemoteInstallComplete(
    options.conn,
    { ...CERUDEND_INSTALL_MODEL, requiredArtifacts: () => [...required] },
    slotDir,
    options.host
  )
  if (!complete) {
    onMissing('a required slot file')
    return null
  }
  return {
    kind: 'cerudend',
    runtime: resolved.runtime,
    entry: resolved.entry,
    version,
    slotDir,
    nodeSha256: resolved.nodeSha256,
    appVersion
  }
}

function compareActiveToBase(
  base: SupervisedCerudendBase | null,
  record: Pick<CerudendActivationRecord, 'active' | 'activeAppVersion'>
): number | null {
  const activeApp = record.active ? record.activeAppVersion : undefined
  if (!base || !activeApp || !isValidAppVersion(activeApp) || !isValidAppVersion(base.appVersion)) {
    return null
  }
  return compareAppVersions(activeApp, base.appVersion)
}

/** True when a strictly newer manual base tarball outranks the committed active slot. */
export function baseOutranksActiveSlot(
  base: SupervisedCerudendBase | null,
  record: Pick<CerudendActivationRecord, 'active' | 'activeAppVersion'>
): boolean {
  return (compareActiveToBase(base, record) ?? 0) < 0
}

/** Reconciles a journal or fence before anything reads the record; only an undo to the base hashes it. */
async function recoverInterruptedActivation(
  options: BootOptions,
  base: SupervisedCerudendBase
): Promise<SupervisedCerudendBootBlocked | null> {
  const recovery = await recoverInterruptedCerudendActivation({
    ...supervisedCerudendRecoveryOptions(options),
    fallbackIncumbent: async (recordBefore) => {
      if (recordBefore.active && !baseOutranksActiveSlot(base, recordBefore)) {
        return null
      }
      const { cerudendVersion, dir } = await base.build()
      return {
        version: cerudendVersion,
        remoteDir: dir,
        buildHash: await readRemoteCerudendBuildHash(options, dir)
      }
    }
  })
  if (recovery.outcome === 'none') {
    return null
  }
  if (recovery.outcome === 'recovered') {
    options.log?.(
      `[serve] Reconciled an interrupted server update (${recovery.resolution}, active ${recovery.activeVersion ?? 'base tarball'}).`
    )
    return null
  }
  return {
    kind: 'blocked',
    code: recovery.code,
    slot: null,
    retry: recovery.outcome === 'pending',
    diagnostic: `An interrupted server update is not reconciled (${recovery.code}): ${recovery.reason}`
  }
}

async function rollBackUnusableSlot(
  options: BootOptions,
  base: SupervisedCerudendBase,
  record: CerudendActivationRecord,
  missing: string
): Promise<SupervisedCerudendBoot> {
  const active = record.active ?? ''
  let predecessor: ResolvedActiveCerudendSlot | null = null
  const result = await rollBackUnchangedCerudendActivation(supervisedCerudendSlotOptions(options), {
    activeVersion: active,
    provePredecessor: async (current) => {
      if (current.previous) {
        let lacks = ''
        predecessor = await resolveSlot(
          options,
          current.previous,
          current.previousAppVersion ?? base.appVersion,
          (what) => (lacks = what)
        )
        return predecessor
          ? { runtimeDir: predecessor.slotDir }
          : { refusal: `The previous slot ${current.previous} is missing ${lacks}.` }
      }
      const recorded = current.previousBase
      if (!recorded) {
        return { refusal: 'The record does not identify the base build this update replaced.' }
      }
      let baseBuild
      try {
        baseBuild = await base.build()
      } catch (error) {
        return { refusal: `The base build could not be found: ${errorMessage(error)}` }
      }
      const { cerudendVersion, dir: baseDir } = baseBuild
      if (
        recorded.cerudendVersion !== cerudendVersion ||
        recorded.buildHash !== (await readRemoteCerudendBuildHash(options, baseDir))
      ) {
        return {
          refusal: `The base tarball is no longer the ${recorded.cerudendVersion} build this update replaced.`
        }
      }
      // The launcher hash proves identity, not that the build can still run.
      const baseArtifacts =
        base.runtime === 'standalone-bun'
          ? CERUDEND_STANDALONE_TARBALL_CORE_ARTIFACTS
          : CERUDEND_TARBALL_CORE_ARTIFACTS
      const present = await Promise.all([
        ...baseArtifacts.map((artifact) => isFile(join(baseDir, artifact))),
        resolveCerudendSlotRuntime(options, baseDir).then((runtime) => runtime !== null)
      ])
      return present.every(Boolean)
        ? { runtimeDir: baseDir }
        : { refusal: 'The base tarball is missing a file or the runtime it needs to run.' }
    }
  })
  if (result.outcome === 'refused') {
    return {
      kind: 'blocked',
      code: result.code,
      slot: active,
      retry: result.retry,
      diagnostic:
        `Active server slot ${active} is missing ${missing} and was not rolled back ` +
        `(${result.code}): ${result.reason} The activation record` +
        `${record.snapshot ? ` and snapshot ${record.snapshot.dirName}` : ''} were left unchanged.`
    }
  }
  options.log?.(
    `[serve] Active server slot ${active} is missing ${missing}; profile state is unchanged, so rolled back to ${result.record.active ?? 'the base tarball'}.`
  )
  return predecessor
    ? { kind: 'active', slot: predecessor }
    : { kind: 'base', reason: 'rolled-back' }
}

export async function selectSupervisedCerudendBoot(
  options: BootOptions
): Promise<SupervisedCerudendBoot> {
  rememberSupervisorFenceTokens(options.userDataPath)
  const base = await readBootBase(options.appRoot, options.userDataPath)
  if (!base || base.kind === 'blocked') {
    return base ?? { kind: 'base', reason: 'not-node-tarball' }
  }
  let record: CerudendActivationRecord
  const target = { conn: options.conn, host: options.host, remoteHome: options.userDataPath }
  try {
    // Checked first: recovery reads the record leniently and may commit over damage.
    await readCerudendActivationRecordStrict(target)
    const interrupted = await recoverInterruptedActivation(options, base)
    if (interrupted) {
      return interrupted
    }
    record = await readCerudendActivationRecordStrict(target)
  } catch (error) {
    return {
      kind: 'blocked',
      code: 'cerudend_boot_record_unreadable',
      slot: null,
      retry: false,
      diagnostic: `The server's activation state could not be read, so nothing was started and no slot was chosen: ${errorMessage(error)} The record, slots and snapshots were left unchanged; repair or remove the record to recover.`
    }
  }
  if (!record.active) {
    return { kind: 'base', reason: 'no-active-slot' }
  }
  const order = compareActiveToBase(base, record)
  // Only a provably newer manual tarball outranks a committed slot.
  if (order !== null && order < 0) {
    options.log?.(
      `[serve] Base tarball ${base.appVersion} is newer than active slot ${record.activeAppVersion}; booting the base tarball.`
    )
    return { kind: 'base', reason: 'newer-base' }
  }
  let missing = ''
  const slot = await resolveSlot(
    options,
    record.active,
    record.activeAppVersion ?? base.appVersion,
    (w) => (missing = w)
  )
  if (!slot) {
    return rollBackUnusableSlot(options, base, record, missing)
  }
  if (order !== null && order > 0) {
    options.log?.(
      `[serve] Active slot ${record.activeAppVersion} (${record.active}) outranks older base tarball ${base.appVersion}; booting the active slot.`
    )
  }
  return { kind: 'active', slot }
}
