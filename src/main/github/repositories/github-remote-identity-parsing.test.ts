import { describe, expect, it } from 'vitest'
import {
  gitHubSshConfigHostAlias,
  parseGitHubOwnerRepo,
  parseGitHubOwnerRepoWithResolvedSshHostname,
  parseGitHubRemoteIdentity
} from './github-remote-identity-parsing'

describe('parseGitHubOwnerRepo', () => {
  it('reads a Teleport git remote as the GitHub repository it names', () => {
    expect(parseGitHubOwnerRepo('teleport://github.com/gravitational/teleport.git')).toEqual({
      owner: 'gravitational',
      repo: 'teleport'
    })
  })

  it('parses SCP-style GitHub SSH remotes with leading or trailing slashes', () => {
    expect(parseGitHubOwnerRepo('git@github.com:/eoinforker/ceruden.git')).toEqual({
      owner: 'eoinforker',
      repo: 'ceruden'
    })
    expect(parseGitHubOwnerRepo('git@github.com:eoinforker/ceruden/')).toEqual({
      owner: 'eoinforker',
      repo: 'ceruden'
    })
    expect(parseGitHubOwnerRepo('git@github.com:/eoinforker/ceruden.git/')).toEqual({
      owner: 'eoinforker',
      repo: 'ceruden'
    })
  })

  it('preserves SSH host alias expansion for SCP-style remotes with a leading slash', () => {
    const remote = 'git@github-work:/eoinforker/ceruden.git'
    expect(parseGitHubRemoteIdentity(remote)).toEqual({
      host: 'github-work',
      owner: 'eoinforker',
      repo: 'ceruden'
    })
    expect(gitHubSshConfigHostAlias(remote)).toBe('github-work')
    expect(parseGitHubOwnerRepoWithResolvedSshHostname(remote, 'github.com')).toEqual({
      owner: 'eoinforker',
      repo: 'ceruden'
    })
  })

  it('rejects SCP-style remotes with nested paths or empty repo names', () => {
    expect(parseGitHubRemoteIdentity('git@github.com:group/sub/repo.git')).toBeNull()
    expect(parseGitHubRemoteIdentity('git@github.com:eoinforker/.git')).toBeNull()
  })
})
