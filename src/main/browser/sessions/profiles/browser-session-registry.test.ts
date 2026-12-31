import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import * as fsPromises from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import {
  DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
  getCerudenProfileBrowserSessionPartition
} from '../../../../shared/ceruden-profiles/ceruden-profiles'
import { BROWSER_SESSION_META_FILE_NAME } from './browser-session-meta-store'
import { ensureManagedBrowserProfile } from './browser-managed-session-profiles'
import { browserSessionRegistry } from './browser-session-registry'

vi.mock('electron', () => ({ session: { fromPartition: () => ({}) } }))
vi.mock('../partition-policies/browser-session-partition-policies', () => ({
  installBrowserSessionPartitionPolicies: async () => {}
}))
vi.mock('../../extensions/profile-sessions/browser-extension-session-loader', () => ({}))
vi.mock('../../cookies/session-restore/browser-session-cookie-restore', () => ({
  trackBrowserSessionCookies: () => {}
}))
vi.mock('../../cookies/session-restore/browser-session-cookie-clear', () => ({
  clearBrowserProfileCookieJar: async () => {}
}))
vi.mock('../proxy/browser-session-proxy', () => ({}))
vi.mock('../../../network/proxy-settings', () => ({}))
vi.mock('../requests/browser-session-request-gate', () => ({}))

it('merges a new profile with recovered metadata and preserves concurrent additions', async () => {
  const profileDirectory = mkdtempSync(join(tmpdir(), 'ceruden-profile-recovery-'))
  const path = join(profileDirectory, BROWSER_SESSION_META_FILE_NAME)
  const cerudenProfileId = DEFAULT_LOCAL_CERUDEN_PROFILE_ID
  const profile = (id: string) => ({
    id,
    partition: getCerudenProfileBrowserSessionPartition(cerudenProfileId, id),
    label: 'Existing',
    scope: 'isolated',
    source: null
  })
  const owner = { kind: 'worktree', id: 'workspace' } as const
  const first = { ...profile('11111111-1111-1111-1111-111111111111'), owner }
  const second = profile('22222222-2222-2222-2222-222222222222')
  try {
    mkdirSync(path)
    browserSessionRegistry.configureForCerudenProfile({ cerudenProfileId, profileDirectory })
    expect(await browserSessionRegistry.initializeBrowserSessionsFromPersistedState()).toBe(false)
    rmSync(path, { recursive: true })
    writeFileSync(path, JSON.stringify({ profiles: [first] }))
    expect(await ensureManagedBrowserProfile(owner, 'Recovered')).toEqual(first)
    expect(JSON.parse(readFileSync(path, 'utf8')).profiles).toEqual([first])
    const creating = browserSessionRegistry.createProfile('isolated', 'New')
    writeFileSync(path, JSON.stringify({ profiles: [first, second] }))
    const created = await creating
    expect(browserSessionRegistry.getProfile(first.id)).toEqual(first)
    expect(browserSessionRegistry.isPartitionDeferred(first.partition)).toBe(true)
    expect(JSON.parse(readFileSync(path, 'utf8')).profiles).toEqual([first, second, created])
  } finally {
    rmSync(profileDirectory, { recursive: true, force: true })
  }
})

it('keeps extensions disabled and unpinned when an older cookie cleanup read completes', async () => {
  const profileDirectory = mkdtempSync(join(tmpdir(), 'ceruden-cookie-cleanup-'))
  const path = join(profileDirectory, BROWSER_SESSION_META_FILE_NAME)
  try {
    browserSessionRegistry.configureForCerudenProfile({
      cerudenProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
      profileDirectory
    })
    browserSessionRegistry.updateEnabledExtensionIds(() => ({ default: ['extension'] }))
    browserSessionRegistry.updatePinnedExtensionIds(() => ({ default: ['extension'] }))
    using _read = vi.spyOn(fsPromises, 'readFile').mockImplementationOnce(async () => {
      const stale = readFileSync(path, 'utf8')
      browserSessionRegistry.updateEnabledExtensionIds(() => ({}))
      browserSessionRegistry.updatePinnedExtensionIds(() => ({}))
      return stale
    })
    await browserSessionRegistry.clearPendingCookieImport(
      browserSessionRegistry.getDefaultProfile().partition
    )
    expect(browserSessionRegistry.getEnabledExtensionIds('default')).toEqual([])
    expect(browserSessionRegistry.getPinnedExtensionIds('default')).toEqual([])
  } finally {
    rmSync(profileDirectory, { recursive: true, force: true })
  }
})

it('clears both pending import references even if staging missed the metadata', async () => {
  const profileDirectory = mkdtempSync(join(tmpdir(), 'ceruden-profile-clear-'))
  const path = join(profileDirectory, BROWSER_SESSION_META_FILE_NAME)
  const staging = vi
    .spyOn(browserSessionRegistry, 'clearPendingCookieImport')
    .mockResolvedValueOnce()
  try {
    browserSessionRegistry.configureForCerudenProfile({
      cerudenProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
      profileDirectory
    })
    const { partition } = browserSessionRegistry.getDefaultProfile()
    writeFileSync(
      path,
      JSON.stringify({
        pendingCookieDbPath: 'legacy',
        pendingCookieImports: { [partition]: { format: 'scoped', path: 'staged' }, other: 'kept' }
      })
    )
    expect(await browserSessionRegistry.clearProfileSessionCookies('default')).toBe(true)
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    expect(meta.pendingCookieDbPath).toBeNull()
    expect(meta.pendingCookieImports).toEqual({ other: 'kept' })
  } finally {
    staging.mockRestore()
    rmSync(profileDirectory, { recursive: true, force: true })
  }
})
