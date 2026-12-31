// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// PR #70882 put the Ceruden account pane above Stats, so opening Usage details re-read auth on every visit.
it('reuses a recent auth status read for surface mounts but not for explicit refreshes', async () => {
  vi.useFakeTimers()
  const authStatus = vi.fn().mockResolvedValue({ state: 'local', configured: true })
  vi.stubGlobal('api', { cerudenProfiles: { authStatus } })
  const { fetchCerudenProfileAuthStatus } = useAppStore.getState()

  await fetchCerudenProfileAuthStatus('mount')
  await fetchCerudenProfileAuthStatus('mount')
  expect(authStatus).toHaveBeenCalledTimes(1)

  await fetchCerudenProfileAuthStatus()
  expect(authStatus).toHaveBeenCalledTimes(2)

  vi.advanceTimersByTime(60_000)
  await fetchCerudenProfileAuthStatus('mount')
  expect(authStatus).toHaveBeenCalledTimes(3)
})
