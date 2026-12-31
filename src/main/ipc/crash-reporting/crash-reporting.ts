import os from 'node:os'
import { app, clipboard, ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'
import { nativeHangCaptureDirectory } from '../../hang-watchdog/native-hang-capture-store'
import { createPreviousNativeHangReport } from '../../hang-watchdog/previous-native-hang-report'
import { unrecoveredStallImportSettled } from '../../hang-watchdog/previous-unrecovered-stall-import'
import {
  type CrashReportCopyDiagnosticsArgs,
  type CrashReportSubmitArgs,
  formatCrashReportText
} from '../../../shared/crash-reporting/crash-reporting'
import type { CrashOpsDiagnosticsSummary } from '../../../shared/crash-ops/crash-diagnostics-format'
import type { CrashReportStore } from '../../crash-reporting/reports/crash-report-store'
import { getLatestCrashEnvelope, resolveCrashReportsDir } from '../../crash-ops/crash-ring-buffer'
import {
  flushOptInCrashEnvelopes,
  resolveCrashUploadUrl,
  uploadCrashEnvelope
} from '../../crash-ops/crash-uploader'
import { mainProcessState } from '../../startup/main-process-state'
import { rendererCrashBreadcrumbOrigin } from '../../../shared/crash-reporting/crash-breadcrumb-origin'
import { windowOfSender } from '../../window/app-window-registry'
import {
  assertClipboardTextWriteWithinLimit,
  isClipboardTextWriteTooLargeError
} from '../../../shared/clipboard/clipboard-text'
import { formatCrashReportCopyText } from '../../crash-reporting/reports/crash-report-copy-text'
import { recordRendererErrorReport } from './crash-reporting-renderer-error-report'
import { recordRendererBreadcrumbFromRenderer } from './crash-reporting-renderer-breadcrumbs'
import {
  getLatestPendingReport,
  getLatestSendableReport,
  getRequestedCrashReport,
  inFlightSubmissions,
  submittedReportIds
} from './crash-reporting-sendable-reports'
import { buildUncapturedCrashReportText, submitCrashReport } from './crash-reporting-submission'
import { translateMain } from '../../i18n/main-i18n'

export function registerCrashReportingHandlers(
  store: CrashReportStore,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const userDataPath = getCanonicalUserDataPath()
  const directory = nativeHangCaptureDirectory(userDataPath)
  const crashOpsDir = resolveCrashReportsDir(userDataPath)
  const previousHang =
    process.platform === 'darwin'
      ? createPreviousNativeHangReport({
          store,
          directory,
          processStartedAt: Date.now() - process.uptime() * 1000
        })
      : null
  if (ipc === ipcMain) {
    for (const channel of [
      'crashReports:getLatestPending',
      'crashReports:getLatestReport',
      'crashReports:dismiss',
      'crashReports:copyLatestDiagnostics',
      'crashReports:recordRendererError',
      'crashReports:submit',
      'crashReports:getCrashOpsSummary',
      'crashReports:uploadLatestCrashOps'
    ]) {
      ipcMain.removeHandler(channel)
    }
    ipcMain.removeAllListeners('crashReports:recordBreadcrumb')
    ipcMain.on(
      'crashReports:recordBreadcrumb',
      (event, args?: { name?: unknown; data?: unknown }) => {
        const sender = event?.sender
        const origin =
          typeof sender?.id === 'number' ? rendererCrashBreadcrumbOrigin(sender.id) : undefined
        const appWindow = sender ? windowOfSender(sender) : null
        recordRendererBreadcrumbFromRenderer(args, origin, {
          ...(typeof sender?.id === 'number' ? { webContentsId: sender.id } : {}),
          ...(appWindow ? { windowKey: appWindow.windowKey, windowKind: appWindow.kind } : {})
        })
      }
    )
  }

  ipc.handle('crashReports:getLatestPending', () => {
    const optedIn = mainProcessState.store?.getSettings().crashReportsOptIn === true
    if (optedIn) {
      // Lazy background flush only when user explicitly opted in; never blocks startup or returns PII.
      void flushOptInCrashEnvelopes({ optedIn: true, dir: crashOpsDir })
    }
    return getLatestPendingReport(store)
  })

  ipc.handle('crashReports:getLatestReport', async () => {
    // Every platform with the watchdog files the startup stall import; wait so Help never races it.
    await unrecoveredStallImportSettled()
    await previousHang?.ensureImported()
    return getLatestSendableReport(store)
  })

  ipc.handle('crashReports:dismiss', async (_event, args: { reportId: string }) => {
    if (inFlightSubmissions.has(args.reportId)) {
      return store.getById(args.reportId)
    }
    if (submittedReportIds.has(args.reportId)) {
      const report = await store.getById(args.reportId)
      return report ? { ...report, status: 'sent' as const } : null
    }
    return store.dismiss(args.reportId)
  })

  ipc.handle(
    'crashReports:copyLatestDiagnostics',
    async (_event, args?: CrashReportCopyDiagnosticsArgs) => {
      const report = await getRequestedCrashReport(store, args)
      const baseText = report
        ? formatCrashReportText(report, args?.notes)
        : buildUncapturedCrashReportText(args?.notes)
      try {
        await clipboard.writeText(
          assertClipboardTextWriteWithinLimit(
            formatCrashReportCopyText(baseText, args?.submissionFailure)
          )
        )
      } catch (error) {
        if (isClipboardTextWriteTooLargeError(error)) {
          return {
            ok: false as const,
            error: translateMain(
              'crashReporting.errors.diagnosticsTooLargeToCopy',
              'Crash diagnostics are too large to copy safely.'
            )
          }
        }
        throw error
      }
      return { ok: true as const }
    }
  )

  ipc.handle('crashReports:recordRendererError', async (event, args: unknown) => {
    try {
      return await recordRendererErrorReport(store, args, event?.sender?.id)
    } catch (error) {
      console.error('[crash-reporting] Failed to record renderer error report:', error)
      return { ok: false, error: 'Failed to record renderer error report.' }
    }
  })

  ipc.handle('crashReports:submit', async (_event, args: CrashReportSubmitArgs) =>
    submitCrashReport(store, args)
  )

  ipc.handle('crashReports:getCrashOpsSummary', async (): Promise<CrashOpsDiagnosticsSummary> => {
    const latestCrash = await getLatestCrashEnvelope({ dir: crashOpsDir })
    return {
      appVersion: app.getVersion(),
      platform: os.platform(),
      osRelease: os.release(),
      arch: os.arch(),
      mode: 'full-window',
      uploadConfigured: resolveCrashUploadUrl() !== null,
      latestCrash
    }
  })

  ipc.handle('crashReports:uploadLatestCrashOps', async () => {
    const latestCrash = await getLatestCrashEnvelope({ dir: crashOpsDir })
    if (!latestCrash) {
      return { ok: false as const, status: null, reason: 'no_report' as const }
    }
    return uploadCrashEnvelope(latestCrash, {
      explicitUserAction: true,
      dir: crashOpsDir
    })
  })
}
