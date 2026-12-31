import {
  buildPrefilledGitHubIssueUrl,
  formatDiagnosticsClipboardText,
  type CrashDiagnosticsInput,
  type CrashOpsDiagnosticsSummary,
  type DiagnosticsAppMode
} from '../../../../shared/crash-ops/crash-diagnostics-format'

export type RendererErrorSnapshot = {
  error?: Error | null
  boundaryId?: string
  surface?: string
  summary?: CrashOpsDiagnosticsSummary | null
}

function extractStackFrames(error: Error | null | undefined): string[] {
  if (!error?.stack) {
    return []
  }
  return error.stack
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '))
    .slice(0, 10)
}

function readErrorCode(error: Error | null | undefined): string | null {
  if (!error) {
    return null
  }
  const code = Reflect.get(error, 'code')
  return typeof code === 'string' && code.trim() ? code.trim() : null
}

export async function collectRendererDiagnosticsInput(
  snapshot: RendererErrorSnapshot = {}
): Promise<CrashDiagnosticsInput> {
  const api = typeof window !== 'undefined' ? window.api : undefined
  let summary = snapshot.summary ?? null
  if (!summary && api?.crashReports?.getCrashOpsSummary) {
    try {
      summary = await api.crashReports.getCrashOpsSummary()
    } catch {
      summary = null
    }
  }

  const appVersion = summary?.appVersion ?? 'unknown'

  let platform = summary?.platform ?? 'unknown'
  let osRelease = summary?.osRelease
  let arch = summary?.arch ?? 'unknown'
  if (platform === 'unknown' && api?.platform?.get) {
    try {
      const info = api.platform.get()
      platform = info.platform
      osRelease = info.osRelease
      arch = info.arch
    } catch {
      // Fallback to navigator platform below.
    }
  }
  if (platform === 'unknown' && typeof navigator !== 'undefined') {
    platform = navigator.platform || 'browser'
  }

  const mode: DiagnosticsAppMode =
    summary?.mode ?? (api?.crashReports?.getCrashOpsSummary ? 'full-window' : 'web')

  return {
    appVersion,
    platform,
    osRelease,
    arch,
    mode,
    ...(snapshot.error
      ? {
          errorName: snapshot.error.name || 'Error',
          errorCode: readErrorCode(snapshot.error),
          errorMessage: snapshot.error.message || String(snapshot.error),
          stackFrames: extractStackFrames(snapshot.error)
        }
      : {}),
    ...(snapshot.boundaryId ? { boundaryId: snapshot.boundaryId } : {}),
    ...(snapshot.surface ? { surface: snapshot.surface } : {}),
    ...(summary?.latestCrash ? { recentCrash: summary.latestCrash } : {})
  }
}

export async function copyRendererDiagnostics(
  snapshot: RendererErrorSnapshot = {}
): Promise<boolean> {
  const input = await collectRendererDiagnosticsInput(snapshot)
  const text = formatDiagnosticsClipboardText(input)
  try {
    if (window.api?.ui?.writeClipboardText) {
      await window.api.ui.writeClipboardText(text)
      return true
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    return false
  } catch {
    return false
  }
}

export async function buildRendererGitHubIssueUrl(
  snapshot: RendererErrorSnapshot = {}
): Promise<string> {
  const input = await collectRendererDiagnosticsInput(snapshot)
  return buildPrefilledGitHubIssueUrl(input)
}
