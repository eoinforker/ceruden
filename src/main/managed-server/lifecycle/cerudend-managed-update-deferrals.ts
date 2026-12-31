import type { CerudendManagedDeferral } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'

type RecordedDeferral = CerudendManagedDeferral & { deferredAt: string }

/** Which activation a host is on: a version alone repeats when a host moves away and back. */
export type CerudendIncumbent = Pick<CerudendActivationRecord, 'active' | 'activatedAt'>

type StoredDeferral = RecordedDeferral & {
  /** The host's activation when the deferral was recorded. */
  incumbentAtDeferral: CerudendIncumbent
}

const deferrals = new Map<string, StoredDeferral>()

export function recordManagedCerudendUpdateDeferral(
  environmentId: string,
  deferral: CerudendManagedDeferral,
  incumbent: CerudendIncumbent,
  now = new Date()
): void {
  deferrals.set(environmentId, {
    ...deferral,
    deferredAt: now.toISOString(),
    incumbentAtDeferral: { active: incumbent.active, activatedAt: incumbent.activatedAt }
  })
}

export function clearManagedCerudendUpdateDeferral(environmentId: string): void {
  deferrals.delete(environmentId)
}

/** Forget a deferral once the host's activation moves, since it described a host state that is gone
 *  (builds of one release differ only by an unorderable content hash, #38400), or once its candidate
 *  is the build the host runs, since nothing is left to update. */
export function currentManagedCerudendUpdateDeferral(
  environmentId: string,
  incumbent: CerudendIncumbent
): RecordedDeferral | null {
  const stored = deferrals.get(environmentId)
  if (!stored) {
    return null
  }
  const { incumbentAtDeferral, ...deferral } = stored
  if (
    incumbent.active === deferral.candidateVersion ||
    incumbentAtDeferral.active !== incumbent.active ||
    incumbentAtDeferral.activatedAt !== incumbent.activatedAt
  ) {
    clearManagedCerudendUpdateDeferral(environmentId)
    return null
  }
  return deferral
}
