import { describe, expect, it } from 'vitest'
import { stripInheritedAgentSessionEnv } from './parent-agent-session-env'

describe('stripInheritedAgentSessionEnv host credential boundary', () => {
  it('strips inherited Ceruden host integration tokens on POSIX and Windows (case-insensitively)', () => {
    const posixEnv: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      CERUDEN_AZURE_DEVOPS_API_BASE_URL: 'https://tfs.example',
      CERUDEN_AZURE_DEVOPS_TOKEN: 'secret-1',
      CERUDEN_AZURE_DEVOPS_PAT: 'secret-2',
      CERUDEN_AZURE_DEVOPS_ACCESS_TOKEN: 'secret-3',
      CERUDEN_GITEA_TOKEN: 'secret-4',
      CERUDEN_BITBUCKET_ACCESS_TOKEN: 'secret-5',
      CERUDEN_BITBUCKET_API_TOKEN: 'secret-6'
    }
    stripInheritedAgentSessionEnv(posixEnv, { platform: 'linux' })
    expect(posixEnv).toEqual({
      PATH: '/usr/bin',
      CERUDEN_AZURE_DEVOPS_API_BASE_URL: 'https://tfs.example'
    })

    const winEnv: NodeJS.ProcessEnv = {
      PATH: 'C:\\Windows',
      ceruden_azure_devops_token: 'secret-1',
      Ceruden_Azure_Devops_Pat: 'secret-2',
      CERUDEN_AZURE_DEVOPS_ACCESS_TOKEN: 'secret-3',
      Ceruden_Gitea_Token: 'secret-4',
      ceruden_bitbucket_access_token: 'secret-5',
      ceruden_bitbucket_api_token: 'secret-6'
    }
    stripInheritedAgentSessionEnv(winEnv, { platform: 'win32' })
    expect(winEnv).toEqual({ PATH: 'C:\\Windows' })
  })

  it('preserves an explicit launchEnv override if deliberately provided', () => {
    const env: NodeJS.ProcessEnv = { CERUDEN_AZURE_DEVOPS_TOKEN: 'inherited-secret' }
    stripInheritedAgentSessionEnv(env, {
      platform: 'linux',
      launchEnv: { CERUDEN_AZURE_DEVOPS_TOKEN: 'explicit-value' }
    })
    expect(env).toEqual({ CERUDEN_AZURE_DEVOPS_TOKEN: 'explicit-value' })
  })
})
