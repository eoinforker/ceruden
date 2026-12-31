import { describe, expect, it } from 'vitest'
import { getInheritedAgentSessionStampEnvKeysToDelete } from './pi-agent'

const EXPECTED_HOST_CREDENTIAL_KEYS = [
  'CERUDEN_AZURE_DEVOPS_TOKEN',
  'CERUDEN_AZURE_DEVOPS_PAT',
  'CERUDEN_AZURE_DEVOPS_ACCESS_TOKEN',
  'CERUDEN_GITEA_TOKEN',
  'CERUDEN_BITBUCKET_ACCESS_TOKEN',
  'CERUDEN_BITBUCKET_API_TOKEN'
] as const

describe('getInheritedAgentSessionStampEnvKeysToDelete', () => {
  it('includes all Ceruden host credential keys unless overridden in spawnEnv', () => {
    const defaultDeletions = getInheritedAgentSessionStampEnvKeysToDelete(undefined)
    for (const key of EXPECTED_HOST_CREDENTIAL_KEYS) {
      expect(defaultDeletions).toContain(key)
    }

    const withOverride = getInheritedAgentSessionStampEnvKeysToDelete({
      CERUDEN_AZURE_DEVOPS_TOKEN: 'explicit-value'
    })
    expect(withOverride).not.toContain('CERUDEN_AZURE_DEVOPS_TOKEN')
    expect(withOverride).toContain('CERUDEN_AZURE_DEVOPS_PAT')
    expect(withOverride).toContain('CERUDEN_GITEA_TOKEN')
  })
})
