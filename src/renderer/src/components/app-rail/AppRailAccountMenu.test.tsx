import { describe, expect, it } from 'vitest'
import type { CerudenProfileCloudSummary } from '../../../../shared/ceruden-profiles/ceruden-profiles'
import { appRailAccount } from './AppRailAccountMenu'

const CLOUD: CerudenProfileCloudSummary = {
  cloudProfileId: 'c1',
  userId: 'u1',
  email: 'alex@example.com',
  displayName: 'Alex Chen',
  linkedAt: 1
}

describe('appRailAccount', () => {
  it('prefers the display name, then the email, then the fallback', () => {
    expect(appRailAccount(CLOUD, 'Ceruden account')).toEqual({
      name: 'Alex Chen',
      email: 'alex@example.com',
      initial: 'A'
    })
    expect(appRailAccount({ ...CLOUD, displayName: '  ' }, 'Ceruden account').name).toBe(
      'alex@example.com'
    )
    expect(appRailAccount(undefined, 'Ceruden account')).toEqual({
      name: 'Ceruden account',
      email: undefined,
      initial: 'C'
    })
  })
})
