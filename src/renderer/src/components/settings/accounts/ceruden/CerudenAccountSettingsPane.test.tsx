// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store/index'
import type { CerudenProfileAuthStatus } from '../../../../../../shared/ceruden-profiles/ceruden-profiles'
import { CerudenAccountSettingsPane } from './CerudenAccountSettingsPane'

const SIGNED_IN_AUTH: CerudenProfileAuthStatus = {
  activeProfileId: 'local-default',
  configured: true,
  state: 'connected',
  persistence: 'encrypted',
  cloud: {
    cloudProfileId: 'cloud-1',
    userId: 'user-1',
    email: 'pat@example.com',
    displayName: 'Pat Rivera',
    linkedAt: 1
  }
}

beforeEach(() => {
  vi.stubGlobal('api', {
    cerudenProfiles: {
      authStatus: vi.fn().mockResolvedValue(SIGNED_IN_AUTH)
    }
  })
  useAppStore.setState({
    cerudenProfileAuthStatus: SIGNED_IN_AUTH,
    cerudenProfileAuthStatusError: null
  })
})

afterEach(() => {
  cleanup()
  useAppStore.setState({ cerudenProfileAuthStatus: null, cerudenProfileAuthStatusError: null })
  vi.unstubAllGlobals()
})

describe('CerudenAccountSettingsPane', () => {
  it('shows the signed-in account details and sign-out button without a Connected pill', async () => {
    render(<CerudenAccountSettingsPane />)

    expect(await screen.findByText('Pat Rivera')).toBeTruthy()
    expect(screen.getByText('pat@example.com')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.queryByText('Connected')).toBeNull()
  })
})
