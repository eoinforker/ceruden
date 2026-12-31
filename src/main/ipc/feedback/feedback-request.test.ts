import { afterEach, describe, expect, it } from 'vitest'
import { setMainHttpClient } from '../../network/http-client'
import { FEEDBACK_API_URL, FEEDBACK_UNCONFIGURED_ERROR, postFeedback } from './feedback-request'

const TEST_FEEDBACK_URL = 'https://example.invalid/v1/feedback'
const SAMPLE_BODY = {
  feedback: 'The diff card shows a stray line number.',
  submissionType: 'feedback' as const,
  githubLogin: null,
  githubEmail: null,
  appVersion: '0.0.0-test',
  platform: 'darwin' as const,
  osRelease: '23.0.0',
  arch: 'arm64'
}

describe('postFeedback', () => {
  afterEach(() => {
    setMainHttpClient(null)
  })

  it('does not default FEEDBACK_API_URL to upstream ceruden.com and rejects blank URLs without fetching', async () => {
    const calls: string[] = []
    setMainHttpClient({
      proxySession: () => null,
      fetch: async (url) => {
        calls.push(url)
        return new Response('{"ok":true}', { status: 200 })
      }
    })

    expect(FEEDBACK_API_URL).toBe('')
    await expect(postFeedback(FEEDBACK_API_URL, SAMPLE_BODY)).rejects.toThrow(
      FEEDBACK_UNCONFIGURED_ERROR
    )
    expect(calls).toHaveLength(0)
  })

  it('sends the feedback POST through the main proxy-aware HTTP client', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    setMainHttpClient({
      proxySession: () => null,
      fetch: async (url, init) => {
        calls.push({ url, init })
        return new Response('{"ok":true}', { status: 200 })
      }
    })

    const response = await postFeedback(TEST_FEEDBACK_URL, SAMPLE_BODY)

    expect(response.status).toBe(200)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(TEST_FEEDBACK_URL)
    expect(calls[0]?.init?.method).toBe('POST')
  })
})
