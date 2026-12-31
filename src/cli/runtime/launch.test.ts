import type * as ChildProcess from 'node:child_process'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const spawnMock = vi.hoisted(() =>
  vi.fn((_command: string, _args: string[], _options: { env?: NodeJS.ProcessEnv }) => ({
    once: vi.fn(),
    unref: vi.fn()
  }))
)
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof ChildProcess>()),
  spawn: spawnMock
}))

import { launchCerudenApp } from './launch'

describe('launchCerudenApp', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    spawnMock.mockClear()
  })

  it('keeps the WSL bridge caller context out of the app and its terminals', () => {
    vi.stubEnv('CERUDEN_OPEN_COMMAND', '')
    vi.stubEnv('CERUDEN_APP_EXECUTABLE', '/opt/ceruden/ceruden')
    vi.stubEnv('CERUDEN_USER_DATA_PATH', '/tmp/ceruden-launch-test-profile')
    vi.stubEnv('CERUDEN_CLI_CWD', '/home/me/repo')
    vi.stubEnv('CERUDEN_CLI_WSL_DISTRO', 'Ubuntu')

    launchCerudenApp()

    expect(spawnMock).toHaveBeenCalledTimes(1)
    const { env } = spawnMock.mock.calls[0][2]
    expect(env).not.toHaveProperty('CERUDEN_CLI_CWD')
    expect(env).not.toHaveProperty('CERUDEN_CLI_WSL_DISTRO')
    expect(env?.CERUDEN_USER_DATA_PATH).toBe(resolve('/tmp/ceruden-launch-test-profile'))
  })
})
