/** Reject activation over state a newer host build may already have migrated. */
import { compareAppVersions } from '../../../shared/app-lifecycle/identity/app-version'
import type { CerudendActivationRecord } from './cerudend-activation-record'

export type CerudendHostVersionRefusal = 'host-newer'

export function refuseCerudendHostDowngrade(
  record: CerudendActivationRecord,
  candidateVersion: string,
  appVersion: string
): CerudendHostVersionRefusal | null {
  // Restarting the stopped build cannot downgrade state.
  if (record.active === null && record.previous === candidateVersion) {
    return null
  }
  // Older Stop records omit app version; refuse only proven newer hosts or they would be stranded.
  if (!record.activeAppVersion) {
    return null
  }
  return compareAppVersions(record.activeAppVersion, appVersion) > 0 ? 'host-newer' : null
}
