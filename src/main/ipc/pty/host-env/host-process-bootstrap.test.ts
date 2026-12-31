import { expect, it } from 'vitest'
import {
  claimHostMallocTunables,
  dropInheritedCerudenIdentityEnv,
  withHostProcessBootstrap
} from './host-process-bootstrap'
import { stripInheritedCerudenIdentityEnv } from './inherited-ceruden-identity-env'

it('rejects copied and expired tokens before changing the host environment', () => {
  const env = {
    CERUDEN_PANE_KEY: 'pane',
    CERUDEN_HOST_MALLOC_TUNABLES: 'host',
    GLIBC_TUNABLES: 'host'
  }
  const original = { ...env }
  const expired = withHostProcessBootstrap(
    'daemon-entry',
    (host) => {
      expect(() => dropInheritedCerudenIdentityEnv({ ...host })).toThrow()
      expect(() => claimHostMallocTunables({ ...host })).toThrow()
      return host
    },
    env
  )
  expect(() => dropInheritedCerudenIdentityEnv(expired)).toThrow()
  expect(() => claimHostMallocTunables(expired)).toThrow()
  expect(env).toEqual(original)
})

it('sanitizes a fresh Windows child map and keeps standalone user shim overrides', () => {
  const env = Object.freeze({
    Ceruden_Pane_Key: 'pane',
    ceruden_agent_teams_team_id: 'team',
    Ceruden_Agent_Teams_Shim_Bin: 'shim',
    PaTh: 'bin'
  })
  expect(stripInheritedCerudenIdentityEnv(env, 'win32')).toEqual({ PaTh: 'bin' })
  const override = { Ceruden_Agent_Teams_Shim_Bin: 'mine' }
  const child = stripInheritedCerudenIdentityEnv(override, 'win32')
  expect(child).toEqual(override)
  expect(child).not.toBe(override)
  expect(stripInheritedCerudenIdentityEnv(env, 'linux')).toEqual(env)
})
