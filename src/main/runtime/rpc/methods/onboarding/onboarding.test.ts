import { describe, expect, it } from 'vitest'
import classes from '../../callers/teammate-method-classes.json'
import { MOBILE_HOST_UPDATE_RPC_METHODS } from '../../server/runtime-rpc-mobile-host-update-methods'
import { ONBOARDING_METHODS } from './onboarding'

describe('onboarding.setupFreeStarter RPC policy', () => {
  it('restricts onboarding.setupFreeStarter to host-admin owner callers and refuses teammates', () => {
    const method = ONBOARDING_METHODS.find((entry) => entry.name === 'onboarding.setupFreeStarter')
    expect(method).toMatchObject({
      name: 'onboarding.setupFreeStarter',
      permission: 'host-admin',
      share: 'not-shared'
    })
    expect(classes.refused).toContain('onboarding.setupFreeStarter')
    expect(classes.scoped).not.toContain('onboarding.setupFreeStarter')
    expect(classes.own).not.toContain('onboarding.setupFreeStarter')
    expect(MOBILE_HOST_UPDATE_RPC_METHODS).not.toContain('onboarding.setupFreeStarter')
  })
})
