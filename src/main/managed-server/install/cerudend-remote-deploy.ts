/** Activate under a durable host fence/journal only after candidate readiness. Recover the incumbent only with safe profile state; retain changed state/snapshot for explicit recovery. */
import { logCerudendActivationOutcome } from '../activation/cerudend-activation-outcome-log'
import { join } from 'node:path'
import type { CerudendHostTransport } from './cerudend-host-transport'
import type { CerudendUpdateForce } from '../activation/cerudend-update-plan'
import { CERUDEND_INSTALL_MODEL } from './remote-install-model'
import { computeRemoteInstallDir, readLocalFullVersion } from './remote-versioned-install'
import { readCerudendActivationRecord } from '../activation/cerudend-activation-record-store'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'
import type { CerudendActivationVerdict } from '../activation/cerudend-activation-gate'
import type { CerudendTerminalCensus } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { installCerudendBundle } from './cerudend-remote-install'
import type { InstallLockWait } from './remote-install-lock'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { CERUDEND_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import { materializeCerudendArtifact } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import { readCerudendBundleTarget } from './cerudend-deployment-target'
import { resolveCerudendRuntimeTarget } from '../lifecycle/cerudend-runtime-target'
import {
  cerudendNodeRuntimeInstallOptions,
  type NodeRuntimeDownloadBudget
} from './cerudend-node-runtime-install-options'
import {
  cerudendActivationFenceExists,
  resolveCerudendActivationReadinessTimeout,
  withCerudendActivationLock
} from '../activation/cerudend-activation-lock'
import { activateInstalledCerudend } from '../activation/cerudend-installed-activation'
import { cerudendActivationFenceRefusal } from '../activation/cerudend-activation-fence-hold'

export type CerudendDeployOptions = {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  /** An already assembled bundle; otherwise materialize the packaged template for this host. */
  localCerudendDir?: string
  /** The bundle's runtime target; read from `localCerudendDir` or probed when absent. */
  target?: NodeRuntimeTarget
  /** Where the pinned runtime archive is cached; defaults beside the cerudend artifact cache. */
  runtimeCacheRoot?: string
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  /** Caller supplies a protocol-aware census; unanswered host evidence must never become zero live terminals. */
  census: CerudendTerminalCensus
  /** Bind census to its incumbent record; a changed locked record makes earlier counts unverifiable. */
  censusRecord?: CerudendActivationRecord
  /** WSL only: the record and fence this connect read moments ago; skips the same pre-upload reads. */
  preRead?: { record: CerudendActivationRecord; fenceOpen: boolean }
  /** WSL only: a same-version deploy skips its fence; the caller's wake re-checks under its own. */
  sameVersionFencedByCaller?: boolean
  /** Recount under fence just before stopping the same incumbent; uploads may outdate initial counts and failures stay unverifiable. */
  recountCensus: () => Promise<CerudendTerminalCensus>
  /** Best-effort reopen when incumbent keeps serving; admission also expires server-side. */
  releaseIncumbentAdmission: () => Promise<void>
  force?: CerudendUpdateForce
  /** The Ceruden app version activating, recorded so an older client never downgrades the host. */
  appVersion?: string
  /** Reapply version policy under lock because peer activation/stop may land during upload. */
  admitRecord?: (record: CerudendActivationRecord, candidateVersion: string) => string | null
  readinessTimeoutMs?: number
  /** WSL only; SSH hosts always re-hash the runtime (see `installCerudendBundle`). */
  recordedNodeRuntimeProbe?: boolean
  /** WSL only: bounded Node runtime downloads; SSH keeps the default timing. */
  nodeRuntimeDownload?: NodeRuntimeDownloadBudget
  /** WSL only: the host is a distro on this machine (see `installCerudendBundle`). */
  localWslHost?: boolean
  /** Another install holds this version's lock; lets the UI say what the connect waits for. */
  onInstallLockWait?: (wait: InstallLockWait | null) => void
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type CerudendDeployResult =
  | { outcome: 'installed-and-activated'; fullVersion: string; verdict: CerudendActivationVerdict }
  | { outcome: 'already-active'; fullVersion: string }
  | {
      outcome: 'installed-not-activated'
      fullVersion: string
      code: string
      reason: string
      /** The candidate's own preflight or launch check failed; a deferral never sets this. */
      startCheckFailed?: true
      /** This deploy uploaded the slot rather than finding it already installed. */
      freshlyInstalled?: true
      /** Full force may pass this uncounted-census deferral once the candidate proves no daemon. */
      forceable?: true
      liveTerminals?: number
    }

export async function deployCerudend(
  input: CerudendDeployOptions,
  retryClearedFence = true
): Promise<CerudendDeployResult> {
  const target =
    input.target ??
    (input.localCerudendDir
      ? readCerudendBundleTarget(input.localCerudendDir)
      : await resolveCerudendRuntimeTarget(input))
  const runtimeCacheRoot =
    input.runtimeCacheRoot ?? join(getAppEnvironment().getPath('userData'), 'cerudend-artifacts')
  const options = {
    ...input,
    target,
    readinessTimeoutMs: resolveCerudendActivationReadinessTimeout(
      input.readinessTimeoutMs,
      CERUDEND_STARTUP_READINESS_TIMEOUT_MS
    ),
    ...cerudendNodeRuntimeInstallOptions(target, runtimeCacheRoot, input),
    localCerudendDir:
      input.localCerudendDir ??
      (await materializeCerudendArtifact(target, { signal: input.signal }))
  }
  const fullVersion = readLocalFullVersion(options.localCerudendDir)
  const remoteDir = computeRemoteInstallDir(CERUDEND_INSTALL_MODEL, options.remoteHome, fullVersion)
  const held = async (): Promise<CerudendDeployResult> => {
    const { cleared, ...refusal } = await cerudendActivationFenceRefusal(options, 'update')
    // Retry one cleared abandoned fence; repeated abandonment must surface to the caller.
    if (cleared && retryClearedFence) {
      return deployCerudend(
        {
          ...input,
          preRead: undefined,
          sameVersionFencedByCaller: undefined,
          target,
          localCerudendDir: options.localCerudendDir
        },
        false
      )
    }
    return { outcome: 'installed-not-activated', fullVersion, ...refusal }
  }
  // Refuse before upload, then re-read both admission inputs under fence.
  const preUploadRecord = options.preRead?.record ?? (await readCerudendActivationRecord(options))
  const censusRecord = options.censusRecord ?? preUploadRecord
  // An unanswered probe only skips this shortcut; lock acquisition still arbitrates.
  if (
    !options.preRead?.fenceOpen &&
    (await cerudendActivationFenceExists(options).catch(() => false))
  ) {
    return held()
  }

  const installed = await installCerudendBundle(options, fullVersion, remoteDir)
  if (options.sameVersionFencedByCaller && preUploadRecord.active === fullVersion) {
    return { outcome: 'already-active', fullVersion }
  }

  const result = await logCerudendActivationOutcome(
    `update to ${fullVersion}`,
    () =>
      withCerudendActivationLock(
        options,
        (lock) =>
          activateInstalledCerudend({ ...options, censusRecord }, fullVersion, remoteDir, lock),
        held
      ),
    ['installed-and-activated', 'already-active']
  )
  return installed === 'uploaded' && result.outcome === 'installed-not-activated'
    ? { ...result, freshlyInstalled: true }
    : result
}
