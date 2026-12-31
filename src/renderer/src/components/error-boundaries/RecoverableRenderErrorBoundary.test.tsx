// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CERUDEN_GITHUB_ISSUES_URL } from '../../../../shared/crash-ops/crash-diagnostics-format'
import { RecoverableRenderErrorBoundary } from './RecoverableRenderErrorBoundary'

const openAppHttpLinkMock = vi.hoisted(() => vi.fn())
vi.mock('@/lib/browser/navigation/app-http-link-open', () => ({
  openAppHttpLink: openAppHttpLinkMock
}))

function ExplodingSurface(): React.JSX.Element {
  throw new TypeError(
    'Failed on /Users/alice/secret-repo with sk-ant-secretvalue1234567890 ghp_1234567890abcdefghij'
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  openAppHttpLinkMock.mockReset()
  Reflect.deleteProperty(window, 'api')
})

describe('RecoverableRenderErrorBoundary', () => {
  it('offers Copy diagnostics and Report issue with scrubbed details and zero secret leakage', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const writeClipboardText = vi.fn(async (_text: string) => {})
    Object.defineProperty(window, 'api', {
      configurable: true,
      value: {
        ui: { writeClipboardText },
        crashReports: {
          recordRendererError: vi.fn(async () => ({ ok: true, report: null, deduped: true })),
          getCrashOpsSummary: vi.fn(async () => ({
            appVersion: '1.4.225',
            platform: 'darwin',
            osRelease: '24.1.0',
            arch: 'arm64',
            mode: 'full-window',
            uploadConfigured: false,
            latestCrash: null
          }))
        }
      }
    })

    render(
      <RecoverableRenderErrorBoundary boundaryId="chat-surface" surface="workspace-shell">
        <ExplodingSurface />
      </RecoverableRenderErrorBoundary>
    )

    const copyButton = screen.getByRole('button', { name: /Copy diagnostics/i })
    const reportButton = screen.getByRole('button', { name: /Report issue/i })

    fireEvent.click(copyButton)
    await waitFor(() => expect(writeClipboardText).toHaveBeenCalledTimes(1))
    const copiedText = String(writeClipboardText.mock.calls[0]?.[0] ?? '')
    expect(copiedText).toContain('Version: 1.4.225')
    expect(copiedText).toContain('OS: darwin 24.1.0 (arm64)')
    expect(copiedText).toContain('Mode: full-window')
    expect(copiedText).not.toContain('alice')
    expect(copiedText).not.toContain('secret-repo')
    expect(copiedText).not.toContain('sk-ant-secretvalue1234567890')
    expect(copiedText).not.toContain('ghp_1234567890abcdefghij')

    fireEvent.click(reportButton)
    await waitFor(() => expect(openAppHttpLinkMock).toHaveBeenCalledTimes(1))
    const openedUrl = String(openAppHttpLinkMock.mock.calls[0]?.[0] ?? '')
    expect(openedUrl.startsWith(CERUDEN_GITHUB_ISSUES_URL)).toBe(true)
    const decoded = decodeURIComponent(openedUrl)
    expect(decoded).toContain('1.4.225')
    expect(decoded).toContain('full-window')
    expect(decoded).not.toContain('alice')
    expect(decoded).not.toContain('sk-ant-secretvalue1234567890')
  })
})
