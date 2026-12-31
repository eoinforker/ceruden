import { describe, expect, it } from 'vitest'
import {
  buildPrefilledGitHubIssueUrl,
  CERUDEN_GITHUB_ISSUES_URL,
  formatDiagnosticsClipboardText
} from './crash-diagnostics-format'

describe('crash-diagnostics-format', () => {
  it('formats scrubbed clipboard diagnostics and prefilled GitHub issue links without secret leakage', () => {
    const input = {
      appVersion: '1.4.225',
      platform: 'darwin',
      osRelease: '24.1.0',
      arch: 'arm64',
      mode: 'full-window' as const,
      boundaryId: 'workspace-shell',
      surface: 'workspace-shell',
      errorName: 'TypeError',
      errorCode: 'ERR_RENDER',
      errorMessage:
        'Failed reading /Users/alice/secret-repo with sk-ant-secretvalue1234567890 ghp_1234567890abcdefghij prompt="confidential user prompt"',
      stackFrames: ['at render (/Users/alice/secret-repo/src/renderer/App.tsx:12:4)']
    }

    const clipboardText = formatDiagnosticsClipboardText(input)
    expect(clipboardText).toContain('Version: 1.4.225')
    expect(clipboardText).toContain('OS: darwin 24.1.0 (arm64)')
    expect(clipboardText).toContain('Mode: full-window')
    expect(clipboardText).toContain('TypeError (ERR_RENDER)')

    const issueUrl = buildPrefilledGitHubIssueUrl(input)
    expect(issueUrl.startsWith(CERUDEN_GITHUB_ISSUES_URL)).toBe(true)
    expect(issueUrl.length).toBeLessThanOrEqual(2_000)

    const parsed = new URL(issueUrl)
    const body = parsed.searchParams.get('body') ?? ''
    const title = parsed.searchParams.get('title') ?? ''
    const combined = `${title}\n${body}`
    expect(combined).toContain('1.4.225')
    expect(combined).toContain('darwin 24.1.0 (arm64)')
    expect(combined).toContain('full-window')

    for (const secret of [
      'alice',
      'secret-repo',
      'sk-ant-secretvalue1234567890',
      'ghp_1234567890abcdefghij',
      'confidential user prompt'
    ]) {
      expect(clipboardText).not.toContain(secret)
      expect(combined).not.toContain(secret)
    }
  })
})
