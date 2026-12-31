import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { preflightProfileStateRuntime } from '../../persistence/profile-state/startup/profile-state-runtime-preflight'
import {
  CERUDEND_RECORD_STARTUP_QUALIFICATION_ENV,
  CERUDEND_STARTUP_PREFLIGHT_FLAG,
  CERUDEND_PROFILE_PREFLIGHT_TIMEOUT_MS,
  parseCerudendProfilePreflight,
  cerudendProfilePreflightResponseSchema,
  type CerudendPreflightRuntimeIdentity,
  type CerudendProfilePreflightResponse
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import { readCerudendArtifactIdentity } from '../artifact-slots/cerudend-artifact-identity'
import { CERUDEND_EXIT_CONFIGURATION } from '../serve-startup/cerudend-configuration-exit'
import {
  CERUDEND_SERVER_ENTRY_FILENAME,
  CERUDEND_VERSION_FILENAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_CANDIDATE_COMMIT_PROOF } from '../../../shared/remote-runtime/serve-supervisor/cerudend-supervised-update-handoff'
import { CERUDEND_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-node-runtime-identity'
import { isBunCompiledExecutable } from '../../../shared/runtime/bun-compiled-executable'
import { deleteEnvKeys } from '../../../shared/runtime/install-sibling-require'
import { runProcess } from '@ceruden/process-host'
import { preflightCerudendNativeRuntime } from '../native-runtime/cerudend-runtime-native-preflight'
import { cerudendStartRecordsDirectory } from './cerudend-start-records'
import { cerudendCompileCacheEnv } from './cerudend-compile-cache'
import {
  consumeCerudendStartupQualification,
  discardCerudendStartupQualification,
  isQualifiableCerudendSlot,
  cerudendStartupQualificationKey,
  cerudendStartupQualificationUnchangedBy,
  recordCerudendStartupQualification
} from './cerudend-startup-qualification'
import {
  isRunningAsBundledCerudendRuntime,
  CerudendBundledRuntimeError,
  resolveBundledCerudendSlot
} from './cerudend-bundled-runtime'

let pendingQualification: { directory: string; key: string } | null = null
// The last marker write; recording fails open, so it never rejects.
let markerRecording: Promise<void> = Promise.resolve()

/** Qualify packaged startup before touching profile indexes, data-root locks or imports. */
export async function preflightBundledCerudendStartup(): Promise<boolean> {
  const directory = resolveBundledCerudendSlot()
  if (!isRunningAsBundledCerudendRuntime(directory)) {
    return false
  }
  const identity = await readInstalledVersion(directory)
  // Windows' child also proves the process identity table, which depends on host services.
  const records = await qualificationDirectory(directory)
  const key =
    records && (await cerudendStartupQualificationKey(directory, identity).catch(() => null))
  if (records && key && (await consumeCerudendStartupQualification(records, key))) {
    pendingQualification = { directory: records, key }
    return true
  }
  try {
    await runStartupPreflightChild(directory, identity)
  } catch (error) {
    if (records) {
      await discardCerudendStartupQualification(records)
    }
    throw error
  }
  pendingQualification = records && key ? { directory: records, key } : null
  return false
}

/** node-pty failed to load at spawn: the next launch must re-probe and report why. */
export async function discardBundledCerudendStartupQualification(): Promise<void> {
  pendingQualification = null
  // A record still renaming its marker into place would recreate it after an earlier unlink.
  await markerRecording
  const records = await qualificationDirectory(resolveBundledCerudendSlot())
  if (records) {
    await discardCerudendStartupQualification(records)
  }
}

/** Where this server's marker lives: in a slot it owns, otherwise in its profile. */
async function qualificationDirectory(directory: string): Promise<string | null> {
  if (process.platform === 'win32') {
    return null
  }
  return (await isQualifiableCerudendSlot(directory))
    ? directory
    : cerudendStartRecordsDirectory(directory)
}

/** A launch whose node-pty probe did not pass must not let the next one skip either probe. */
export function forgetBundledCerudendStartupQualification(): void {
  pendingQualification = null
}

function currentCerudendPreflightRuntimeIdentity(): CerudendPreflightRuntimeIdentity {
  return isBunCompiledExecutable()
    ? { runtime: 'bun', runtimeVersion: process.versions.bun ?? process.versions.node }
    : CERUDEND_NODE_RUNTIME_IDENTITY
}

async function runStartupPreflightChild(directory: string, identity: string): Promise<void> {
  const nonce = randomUUID()
  const compiled = isBunCompiledExecutable()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CERUDEN_BACKGROUND_LAUNCH: '1',
    ...(await cerudendCompileCacheEnv(directory))
  }
  if (compiled) {
    deleteEnvKeys(env, ['BUN_BE_BUN', 'BUN_OPTIONS'])
  }
  // Keep disposable SQLite ownership and native state out of the serving process.
  const result = await runProcess({
    program: process.execPath,
    args: compiled
      ? [CERUDEND_STARTUP_PREFLIGHT_FLAG, nonce]
      : [join(directory, CERUDEND_SERVER_ENTRY_FILENAME), CERUDEND_STARTUP_PREFLIGHT_FLAG, nonce],
    // Reuse the serving runtime code cache for this identical bundle.
    env,
    timeoutMs: CERUDEND_PROFILE_PREFLIGHT_TIMEOUT_MS,
    maxOutputBytes: 64 * 1024,
    terminationBarrier: true
  })
  if (result.code !== 0 || result.timedOut || result.outputTruncated) {
    const Failure =
      result.code === CERUDEND_EXIT_CONFIGURATION ? CerudendBundledRuntimeError : Error
    throw new Failure(`The bundled Ceruden runtime failed readiness: ${result.stderr}`)
  }
  try {
    parseCerudendProfilePreflight(
      result.stdout,
      nonce,
      currentCerudendPreflightRuntimeIdentity(),
      identity
    )
  } catch (cause) {
    throw new CerudendBundledRuntimeError(
      'The bundled runtime returned invalid readiness identity',
      {
        cause
      }
    )
  }
}

/** Call once readiness is published: only a launch that got there lets the next one skip. */
export async function confirmBundledCerudendStartupQualified(): Promise<void> {
  const qualified = pendingQualification
  pendingQualification = null
  if (qualified) {
    markerRecording = recordCerudendStartupQualification(qualified.directory, qualified.key)
    await markerRecording
  }
}

export async function runCerudendProfilePreflight(
  nonce: string | undefined,
  options: { nativeFeatures?: boolean; servedUserDataPath?: string } = {}
): Promise<void> {
  const checkedNonce = z.string().uuid().parse(nonce)
  const directory = resolveBundledCerudendSlot()
  // Host Node rollback launchers do not serve the bundled slot.
  const bundled = isRunningAsBundledCerudendRuntime(directory)
  const fullCheck = async () => {
    let artifactVersion: string
    try {
      artifactVersion = await readCerudendArtifactIdentity(directory)
    } catch (cause) {
      throw new CerudendBundledRuntimeError(
        'The bundled Ceruden artifacts are incomplete or altered',
        {
          cause
        }
      )
    }
    const result = await preflightProfileStateRuntime()
    if (bundled) {
      await preflightCerudendNativeRuntime(options)
    }
    return { artifactVersion, result }
  }
  // A stager asks the candidate itself to vouch for the slot it just fully checked.
  const installed =
    options.nativeFeatures === true &&
    process.env[CERUDEND_RECORD_STARTUP_QUALIFICATION_ENV] === '1' &&
    process.platform !== 'win32' &&
    (await isQualifiableCerudendSlot(directory)) &&
    bundled
      ? await readInstalledVersion(directory)
      : null
  const { value, key } =
    installed === null
      ? { value: await fullCheck(), key: null }
      : await cerudendStartupQualificationUnchangedBy(directory, installed, fullCheck)
  const { artifactVersion, result } = value
  const startupQualified = key !== null && artifactVersion === installed
  if (startupQualified) {
    await recordCerudendStartupQualification(directory, key)
  }
  const runtimeIdentity = isBunCompiledExecutable()
    ? { runtime: 'bun' as const, runtimeVersion: process.versions.bun ?? process.versions.node }
    : { runtime: 'node' as const, runtimeVersion: process.versions.node }
  const servedDaemonProbe =
    options.servedUserDataPath === undefined
      ? null
      : await readServedDaemonProbe(options.servedUserDataPath)
  const response: CerudendProfilePreflightResponse = {
    type: 'ceruden_profile_state_ready',
    nonce: checkedNonce,
    ...runtimeIdentity,
    artifactVersion,
    ...result,
    ...(servedDaemonProbe === null ? {} : servedDaemonProbe),
    candidateCommit: CERUDEND_CANDIDATE_COMMIT_PROOF,
    ...(startupQualified ? { startupQualified } : {})
  }
  console.log(JSON.stringify(response))
}

/** The served data root, never this probe's own, decides which daemons a restart must reach. */
async function readServedDaemonProbe(servedUserDataPath: string): Promise<{
  liveDaemonProtocols: number[] | null
  daemonProtocol?: { protocolVersion: number; previousProtocolVersions: number[] }
}> {
  // A failed probe leaves the crossing unverifiable; it must not fail the candidate itself.
  try {
    // Import lazily: startup preflight loads this module and needs no daemon code.
    const [{ listLiveDaemonProtocols }, { daemonRuntimeDirFor }, protocol] = await Promise.all([
      import('../../daemon/launch/daemon-generation-liveness'),
      import('../../daemon/endpoint/publication/daemon-runtime-dir'),
      import('../../daemon/protocol/daemon-protocol-version')
    ])
    const daemonProtocol = {
      protocolVersion: protocol.PROTOCOL_VERSION,
      previousProtocolVersions: [...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    }
    const liveDaemonProtocols = await listLiveDaemonProtocols(
      daemonRuntimeDirFor(servedUserDataPath),
      [protocol.PROTOCOL_VERSION, ...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    ).catch(() => null)
    return { liveDaemonProtocols, daemonProtocol }
  } catch {
    return { liveDaemonProtocols: null }
  }
}

async function readInstalledVersion(directory: string): Promise<string> {
  try {
    return cerudendProfilePreflightResponseSchema.shape.artifactVersion.parse(
      (await readFile(join(directory, CERUDEND_VERSION_FILENAME), 'utf8')).trim()
    )
  } catch (cause) {
    throw new CerudendBundledRuntimeError(
      'The installed Ceruden artifact version is missing or invalid',
      {
        cause
      }
    )
  }
}
