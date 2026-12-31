import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const login = (account: string) =>
  JSON.stringify({
    access_token: `${account}-access`,
    refresh_token: `${account}-refresh`,
    expiry_date: 1,
    id_token: `${account}-id`
  })

describe.skipIf(process.platform === 'win32')("writing back Gemini CLI's login", () => {
  let home = ''
  afterEach(async () => {
    vi.unstubAllEnvs()
    vi.resetModules()
    await rm(home, { recursive: true, force: true })
  })

  it('keeps a login Gemini CLI saved after Ceruden read the file, and its other fields otherwise', async () => {
    home = await mkdtemp(join(tmpdir(), 'gemini-oauth-'))
    vi.stubEnv('HOME', home)
    const path = join(home, '.gemini', 'oauth_creds.json')
    await mkdir(join(home, '.gemini'))
    await writeFile(path, login('a'))
    const { readGeminiCredentials, saveGeminiCredentials } = await import('./gemini-oauth-sources')

    const stale = await readGeminiCredentials()
    await writeFile(path, login('b'))
    const refreshed = { ...stale!.credentials, access_token: 'a-new' }
    expect(await saveGeminiCredentials(refreshed, stale!.raw)).toBeNull()
    expect(await readFile(path, 'utf8')).toBe(login('b'))

    const current = await readGeminiCredentials()
    await saveGeminiCredentials({ ...current!.credentials, access_token: 'b-new' }, current!.raw)
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({
      access_token: 'b-new',
      refresh_token: 'b-refresh',
      expiry_date: 1,
      id_token: 'b-id'
    })
  })

  it('honors GEMINI_CLI_HOME when reading and saving credentials', async () => {
    home = await mkdtemp(join(tmpdir(), 'gemini-oauth-'))
    const defaultHome = join(home, 'default')
    const customHome = join(home, 'custom')
    await mkdir(join(defaultHome, '.gemini'), { recursive: true })
    await mkdir(join(customHome, '.gemini'), { recursive: true })
    await writeFile(join(defaultHome, '.gemini', 'oauth_creds.json'), login('default'))
    const customPath = join(customHome, '.gemini', 'oauth_creds.json')
    await writeFile(customPath, login('custom'))
    vi.stubEnv('HOME', defaultHome)
    vi.stubEnv('GEMINI_CLI_HOME', customHome)
    const { readGeminiCredentials, saveGeminiCredentials } = await import('./gemini-oauth-sources')

    const snapshot = await readGeminiCredentials()
    expect(snapshot?.credentials.access_token).toBe('custom-access')
    await saveGeminiCredentials(
      { ...snapshot!.credentials, access_token: 'custom-new' },
      snapshot!.raw
    )
    expect(JSON.parse(await readFile(customPath, 'utf8')).access_token).toBe('custom-new')
    expect(
      JSON.parse(await readFile(join(defaultHome, '.gemini', 'oauth_creds.json'), 'utf8'))
        .access_token
    ).toBe('default-access')
  })
})
