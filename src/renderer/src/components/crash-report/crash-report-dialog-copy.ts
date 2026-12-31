import {
  isReactErrorBoundaryReport,
  type CrashReportRecord
} from '../../../../shared/crash-reporting/crash-reporting'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export function formatSummary(report: CrashReportRecord, t: Translate = translate): string {
  if (report.reason === 'main-thread-hang') {
    return t('crashReport.freeze.summary', 'Ceruden stopped responding')
  }
  if (isReactErrorBoundaryReport(report)) {
    const surface = typeof report.details.surface === 'string' ? report.details.surface : null
    return surface
      ? t(
          'auto.components.crash.report.CrashReportDialogSurface.renderErrorIn',
          'React render error in {{surface}}',
          { surface }
        )
      : t('auto.components.crash.report.CrashReportDialogSurface.renderError', 'React render error')
  }
  return `${report.processType} ${report.reason}${
    report.exitCode === null ? '' : ` (exit ${report.exitCode})`
  }`
}

export function getDialogTitle(report: CrashReportRecord | null, t: Translate = translate): string {
  if (report?.reason === 'main-thread-hang') {
    return t('crashReport.freeze.title', 'Report a freeze')
  }
  if (!report) {
    return t('auto.components.crash.report.CrashReportDialogSurface.reportTitle', 'Report a crash')
  }
  return report && isReactErrorBoundaryReport(report)
    ? t(
        'auto.components.crash.report.CrashReportDialogSurface.uiErrorTitle',
        'Part of Ceruden stopped working'
      )
    : t(
        'auto.components.crash.report.CrashReportDialogSurface.closedTitle',
        'Ceruden closed unexpectedly'
      )
}

export function getDialogDescription(
  report: CrashReportRecord | null,
  t: Translate = translate
): string {
  if (report?.reason === 'main-thread-hang') {
    return t(
      'crashReport.freeze.description',
      'Send the saved freeze report to help us understand what happened.'
    )
  }
  if (!report) {
    return t(
      'auto.components.crash.report.CrashReportDialogSurface.reportDescription',
      'Send a privacy-safe crash report. Recent redacted diagnostic logs are included when available.'
    )
  }
  return report && isReactErrorBoundaryReport(report)
    ? t(
        'auto.components.crash.report.CrashReportDialogSurface.uiErrorDescription',
        'The rest still works. Send a privacy-safe report so we can fix it.'
      )
    : t(
        'components.crash.report.CrashReportDialogSurface.closedSummary',
        'Send a privacy-safe report so we can fix it.'
      )
}

export function getNotesPlaceholder(
  report: CrashReportRecord | null,
  t: Translate = translate
): string {
  if (report?.reason === 'main-thread-hang') {
    return t('crashReport.freeze.notes', 'Optional: what were you doing before Ceruden froze?')
  }
  if (!report) {
    return t(
      'auto.components.crash.report.CrashReportDialogSurface.reportNotesPlaceholder',
      'Optional: what happened?'
    )
  }
  return report && isReactErrorBoundaryReport(report)
    ? t(
        'auto.components.crash.report.CrashReportDialogSurface.uiErrorNotesPlaceholder',
        'What were you doing? (optional)'
      )
    : t(
        'components.crash.report.CrashReportDialogSurface.closedNotesQuestion',
        'What were you doing? (optional)'
      )
}
