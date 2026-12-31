import {
  planManagedCerudendAutoUpdate,
  type ManagedCerudendAutoUpdateSkip
} from './cerudend-managed-update-decision'
import { CerudendCrashLoopError } from './cerudend-managed-crash-loop'
import { materializeCerudendArtifact } from '../../cerudend/artifact-slots/cerudend-artifact-materializer'
import {
  CerudendArtifactsUnavailableError,
  CerudendHostUnsupportedError
} from '../../cerudend/diagnostics/cerudend-host-unavailable'
import { findIncompleteManagedCerudendMigration } from './cerudend-managed-migration-status'
import { CERUDEND_ACTIVATION_FENCE_BUSY_CODE } from '../activation/cerudend-activation-fence-hold'
import { resolveLinkedCerudendContext } from './cerudend-managed-runtime-context'
import { runManagedCerudendUpdate } from './cerudend-runtime-maintenance'
import { withManagedCerudendLifecycle } from './cerudend-managed-lifecycle'
import type { CerudendUpdateDeferCode } from '../activation/cerudend-update-plan'
import { readLocalFullVersion } from '../install/remote-versioned-install'

export type ManagedCerudendAutoUpdateOutcome =
  | { outcome: 'skipped'; reason: ManagedCerudendAutoUpdateSkip }
  | { outcome: 'updated'; activeVersion: string }
  | { outcome: 'deferred'; code: string; reason: string }
  /** Candidate rejection or update failure; consult host state before assuming the incumbent serves. */
  | { outcome: 'failed'; reason: string }

const WAITING_CODES: ReadonlySet<string> = new Set<
  CerudendUpdateDeferCode | typeof CERUDEND_ACTIVATION_FENCE_BUSY_CODE
>([
  CERUDEND_ACTIVATION_FENCE_BUSY_CODE,
  'cerudend_update_terminals_running',
  'cerudend_update_terminal_census_unavailable',
  'cerudend_update_strands_live_terminals',
  'cerudend_update_daemon_protocol_unverifiable',
  'cerudend_update_ends_in_process_terminals',
  'cerudend_update_chats_running',
  'cerudend_update_chats_uncounted'
])

/** Temporary deferrals retry on later connects; interrupted activations require recovery. */
export function isWaitingCerudendUpdateDeferral(code: string): boolean {
  return WAITING_CODES.has(code)
}

export async function autoUpdateManagedCerudendEnvironment(
  userDataPath: string,
  args: {
    environmentId: string
    appVersion: string
    /** Read under the lifecycle lock to observe prior overlapping attempts. */
    failedBefore: () => boolean
    onUpdating: () => void
  }
): Promise<ManagedCerudendAutoUpdateOutcome> {
  return await withManagedCerudendLifecycle(userDataPath, args.environmentId, async (managed) => {
    // Restarting during migration would race cutover staging.
    if (findIncompleteManagedCerudendMigration(userDataPath, managed.environment.id)) {
      return { outcome: 'skipped', reason: 'migrating' }
    }
    const context = await resolveLinkedCerudendContext(managed.environment, managed.deployment)
    const candidateVersion = await bundledManagedCerudendVersion(context.serverTarget)
    const plan = planManagedCerudendAutoUpdate({
      record: context.activationRecord,
      candidateVersion,
      appVersion: args.appVersion,
      failedBefore: args.failedBefore()
    })
    if (plan.action === 'skip') {
      return { outcome: 'skipped', reason: plan.reason }
    }
    args.onUpdating()
    let lockedSkip: ManagedCerudendAutoUpdateSkip | null = null
    try {
      const result = await runManagedCerudendUpdate(userDataPath, managed, context, {
        // Another desktop may activate or stop a newer build during upload; recheck under the fence.
        admitRecord: (record) => {
          const locked = planManagedCerudendAutoUpdate({
            record,
            candidateVersion,
            appVersion: args.appVersion,
            failedBefore: false
          })
          if (locked.action === 'update') {
            return null
          }
          lockedSkip = locked.reason
          return `Auto-update skipped under the host fence: ${locked.reason}.`
        }
      })
      if (lockedSkip) {
        return { outcome: 'skipped', reason: lockedSkip }
      }
      if (result.outcome !== 'deferred') {
        return { outcome: 'updated', activeVersion: result.activeVersion }
      }
      return isWaitingCerudendUpdateDeferral(result.code)
        ? { outcome: 'deferred', code: result.code, reason: result.reason }
        : { outcome: 'failed', reason: result.reason }
    } catch (error) {
      // The host already runs this build; the brake's reason shows on its server status instead.
      if (error instanceof CerudendCrashLoopError) {
        return { outcome: 'skipped', reason: 'current' }
      }
      return { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) }
    }
  })
}

type CerudendTarget = Parameters<typeof materializeCerudendArtifact>[0]

// Packaged templates cannot change during this session; avoid repeated hashing.
const bundledVersions = new Map<CerudendTarget, Promise<string | null>>()

/** This build's cerudend version for `target`; null when the build bundles none for it. */
export function bundledManagedCerudendVersion(target: CerudendTarget): Promise<string | null> {
  let version = bundledVersions.get(target)
  if (!version) {
    version = materializeCerudendArtifact(target).then(readLocalFullVersion, (error: unknown) => {
      if (
        error instanceof CerudendHostUnsupportedError ||
        error instanceof CerudendArtifactsUnavailableError
      ) {
        return null
      }
      throw error
    })
    // A transient local failure must not stick for the session.
    version.catch(() => bundledVersions.delete(target))
    bundledVersions.set(target, version)
  }
  return version
}
