import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CONNECTION_DIAGNOSTICS_UNCONFIGURED_ERROR,
  resolveConnectionDiagnosticsEndpoint,
  submitConnectionDiagnostics
} from './connection-diagnostics-submission'

const SAMPLE_SUBMISSION = {
  report: 'Connection report',
  appVersion: '1.0.0',
  platform: 'ios 18.0'
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('mobile connection diagnostics submission decoupling', () => {
  it('fails closed without calling fetch when EXPO_PUBLIC_CERUDEN_FEEDBACK_URL is unset', async () => {
    vi.stubEnv('EXPO_PUBLIC_CERUDEN_FEEDBACK_URL', '')
    vi.stubEnv('EXPO_PUBLIC_PERIENT_FEEDBACK_URL', '')
    const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }))

    expect(resolveConnectionDiagnosticsEndpoint()).toBeNull()
    await expect(submitConnectionDiagnostics(SAMPLE_SUBMISSION, fetchSpy)).resolves.toEqual({
      ok: false,
      error: CONNECTION_DIAGNOSTICS_UNCONFIGURED_ERROR
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('rejects non-HTTPS non-loopback or credentialed endpoint overrides', async () => {
    const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }))

    expect(
      resolveConnectionDiagnosticsEndpoint('http://feedback.example.com/v1/feedback')
    ).toBeNull()
    expect(
      resolveConnectionDiagnosticsEndpoint('https://user:pass@feedback.example.com/v1/feedback')
    ).toBeNull()
    expect(resolveConnectionDiagnosticsEndpoint('not-a-url')).toBeNull()

    await expect(
      submitConnectionDiagnostics(SAMPLE_SUBMISSION, fetchSpy, 'http://feedback.example.com/v1')
    ).resolves.toEqual({
      ok: false,
      error: CONNECTION_DIAGNOSTICS_UNCONFIGURED_ERROR
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it.each(['EXPO_PUBLIC_CERUDEN_FEEDBACK_URL', 'EXPO_PUBLIC_PERIENT_FEEDBACK_URL'])(
    'submits to the endpoint configured in %s',
    async (name) => {
      vi.stubEnv('EXPO_PUBLIC_CERUDEN_FEEDBACK_URL', '')
      vi.stubEnv(name, 'https://feedback.ceruden.example/v1/feedback')
      const fetchSpy = vi.fn(async () => new Response(null, { status: 200 }))

      expect(resolveConnectionDiagnosticsEndpoint()).toBe(
        'https://feedback.ceruden.example/v1/feedback'
      )
      await expect(submitConnectionDiagnostics(SAMPLE_SUBMISSION, fetchSpy)).resolves.toEqual({
        ok: true
      })
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(fetchSpy).toHaveBeenCalledWith(
        'https://feedback.ceruden.example/v1/feedback',
        expect.objectContaining({ method: 'POST' })
      )
    }
  )
})
