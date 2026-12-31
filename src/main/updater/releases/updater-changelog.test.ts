import { afterEach, describe, expect, it } from 'vitest'
import { setMainHttpClient } from '../../network/http-client'
import { fetchChangelog } from './updater-changelog'

describe('fetchChangelog', () => {
  afterEach(() => {
    setMainHttpClient(null)
  })

  it('fetches from eoinforker/ceruden releases and uses its releases page as fallback URL', async () => {
    const urls: string[] = []
    setMainHttpClient({
      proxySession: () => null,
      fetch: async (url) => {
        urls.push(url)
        return new Response(
          JSON.stringify([
            {
              version: '1.5.0',
              title: 'New release',
              description: 'Highlights',
              mediaUrl: 'https://github.com/eoinforker/ceruden/releases/download/v1.5.0/demo.png',
              releaseNotesUrl: 'https://github.com/eoinforker/ceruden/releases/tag/v1.5.0'
            }
          ]),
          { status: 200 }
        )
      }
    })

    const result = await fetchChangelog('1.5.1', '1.4.214')
    expect(urls).toEqual([
      'https://github.com/eoinforker/ceruden/releases/latest/download/changelog.json'
    ])
    expect(result?.release.releaseNotesUrl).toBe('https://github.com/eoinforker/ceruden/releases')
  })

  it('returns null cleanly when the release changelog feed is absent', async () => {
    setMainHttpClient({
      proxySession: () => null,
      fetch: async () => new Response('', { status: 404 })
    })

    await expect(fetchChangelog('1.5.0', '1.4.214')).resolves.toBeNull()
  })
})
