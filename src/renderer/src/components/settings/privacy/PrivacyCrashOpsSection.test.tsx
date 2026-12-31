// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CERUDEN_GITHUB_ISSUES_URL } from '../../../../../shared/crash-ops/crash-diagnostics-format'
import { createGlobalSettingsFixture } from '../../../../../shared/settings/global-settings-test-fixture'
import { PrivacyCrashOpsSection } from './PrivacyCrashOpsSection'

const openAppHttpLinkMock = vi.hoisted(() => vi.fn())
const updateSettingsMock = vi.hoisted(() => vi.fn(async () => {}))

vi.mock('@/lib/browser/navigation/app-http-link-open', () => ({
  openAppHttpLink: openAppHttpLinkMock
}))

vi.mock('@/store/actions', () => ({
  appStoreActions: {
    updateSettings: updateSettingsMock
  }
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  openAppHttpLinkMock.mockReset()
  updateSettingsMock.mockReset()
  Reflect.deleteProperty(window, 'api')
})

describe('PrivacyCrashOpsSection', () => {
  it('defaults anonymous crash reporting to OFF and toggles crashReportsOptIn cleanly', async () => {
    const writeClipboardText = vi.fn(async (_text: string) => {})
    const uploadLatestCrashOps = vi.fn(async () => ({ ok: true as const, status: 202 }))
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        ui: { writeClipboardText },
        crashReports: {
          getCrashOpsSummary: vi.fn(async () => ({
            appVersion: '1.4.225',
            platform: 'linux',
            osRelease: '6.8.0',
            arch: 'x64',
            mode: 'full-window',
            uploadConfigured: true,
            latestCrash: {
              schemaVersion: 1,
              id: 'crash-1',
              timestamp: '2026-12-30T00:00:00.000Z',
              appVersion: '1.4.225',
              os: 'linux',
              osRelease: '6.8.0',
              arch: 'x64',
              role: 'fast-window-engine',
              kind: 'uncaughtException',
              errorName: 'Error',
              errorCode: 'ECONNRESET',
              errorMessage: 'socket hang up',
              stackFrames: ['at engine (<app>/out/main/fast-window-engine.js:12:4)'],
              uptimeSec: 18
            }
          })),
          uploadLatestCrashOps
        }
      }
    })

    const settings = createGlobalSettingsFixture()
    render(<PrivacyCrashOpsSection settings={settings} />)

    const toggle = screen.getByRole('switch', { name: /Send anonymous crash reports/i })
    expect(toggle.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(toggle)
    await waitFor(() =>
      expect(updateSettingsMock).toHaveBeenCalledWith({ crashReportsOptIn: true })
    )

    await waitFor(() => expect(screen.getByText(/socket hang up/i)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /Copy diagnostics/i }))
    await waitFor(() => expect(writeClipboardText).toHaveBeenCalledTimes(1))
    expect(String(writeClipboardText.mock.calls[0]?.[0] ?? '')).toContain('socket hang up')

    fireEvent.click(screen.getByRole('button', { name: /Report issue/i }))
    await waitFor(() => expect(openAppHttpLinkMock).toHaveBeenCalledTimes(1))
    expect(
      String(openAppHttpLinkMock.mock.calls[0]?.[0] ?? '').startsWith(CERUDEN_GITHUB_ISSUES_URL)
    ).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /Send report/i }))
    await waitFor(() => expect(uploadLatestCrashOps).toHaveBeenCalledTimes(1))
  })
})
