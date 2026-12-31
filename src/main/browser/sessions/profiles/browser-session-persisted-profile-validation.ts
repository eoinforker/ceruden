import { getCerudenProfileBrowserSessionPartition } from '../../../../shared/ceruden-profiles/ceruden-profiles'
import type { BrowserSessionProfile } from '../../../../shared/browser/workspaces/browser-workspace-types'

const BROWSER_SESSION_PROFILE_ID_RE =
  /^[\da-f-]{8}-[\da-f-]{4}-[\da-f-]{4}-[\da-f-]{4}-[\da-f-]{12}$/

// Persisted metadata must not add arbitrary partitions to the webview allowlist.
export function isValidPersistedBrowserSessionProfile(
  profile: unknown,
  activeCerudenProfileId: string
): profile is BrowserSessionProfile {
  if (!profile || typeof profile !== 'object') {
    return false
  }
  const candidate = profile as Partial<BrowserSessionProfile>
  return (
    candidate.id !== 'default' &&
    candidate.scope !== 'default' &&
    typeof candidate.id === 'string' &&
    typeof candidate.partition === 'string' &&
    typeof candidate.label === 'string' &&
    isProfileOwnedSessionPartition(candidate.id, candidate.partition, activeCerudenProfileId)
  )
}

function isProfileOwnedSessionPartition(
  profileId: string,
  partition: string,
  activeCerudenProfileId: string
): boolean {
  return (
    BROWSER_SESSION_PROFILE_ID_RE.test(profileId) &&
    partition === getCerudenProfileBrowserSessionPartition(activeCerudenProfileId, profileId)
  )
}
