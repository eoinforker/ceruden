import { useEffect } from 'react'
import { isStarterProject } from '@/lib/agent-session/launch/thread-place'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'

const STORAGE_KEY_PREFIX = 'ceruden:right-sidebar-fresh-default:v1:'
const appliedProfiles = new Set<string>()

function readApplied(profileKey: string): boolean {
  if (appliedProfiles.has(profileKey)) {
    return true
  }
  try {
    return window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${profileKey}`) === '1'
  } catch {
    return false
  }
}

function markApplied(profileKey: string): void {
  appliedProfiles.add(profileKey)
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${profileKey}`, '1')
  } catch {
    // Ignore storage failures in restricted browser environments.
  }
}

/**
 * Collapses the right sidebar once on a brand-new profile seeded with rightSidebarOpenByDefault=false
 * before any real project or workspace is active, while leaving existing profiles and user toggles intact.
 */
export function useFreshProfileRightSidebar(hasActiveWorktree: boolean): void {
  const profileKey = useAppStoreKey('activeCerudenProfileId', (id) => id ?? 'default')
  const shouldCollapse = useAppStoreFields(
    ['persistedUIReady', 'settings', 'rightSidebarOpen', 'repos'],
    (state) =>
      state.persistedUIReady &&
      state.settings?.rightSidebarOpenByDefault === false &&
      state.rightSidebarOpen &&
      !hasActiveWorktree &&
      !state.repos.some((repo) => !isStarterProject(repo))
  )

  useEffect(() => {
    if (!shouldCollapse || readApplied(profileKey)) {
      return
    }
    markApplied(profileKey)
    appStoreActions.setRightSidebarOpen(false)
  }, [profileKey, shouldCollapse])
}

export function resetFreshProfileRightSidebarForTest(): void {
  appliedProfiles.clear()
}
