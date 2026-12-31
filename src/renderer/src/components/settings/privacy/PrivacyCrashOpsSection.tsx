import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Bug, Clipboard, ExternalLink, Loader2, Send, ShieldAlert } from 'lucide-react'
import { useMountedRef } from '@/hooks/useMountedRef'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import type { CrashOpsDiagnosticsSummary } from '../../../../../shared/crash-ops/crash-diagnostics-format'
import {
  buildRendererGitHubIssueUrl,
  copyRendererDiagnostics
} from '@/diagnostics/crash-reporting/renderer-diagnostics-context'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { appStoreActions } from '@/store/actions'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { Button } from '../../ui/button'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import { PRIVACY_SETTING_ANCHORS } from './privacy-search'

type PrivacyCrashOpsSectionProps = {
  settings: GlobalSettings
}

async function runToggleCrashReportsOptIn(
  nextValue: boolean,
  mountedRef: React.RefObject<boolean>,
  setSavingOptIn: (value: boolean) => void
): Promise<void> {
  setSavingOptIn(true)
  try {
    await appStoreActions.updateSettings({ crashReportsOptIn: nextValue })
  } finally {
    if (mountedRef.current) {
      setSavingOptIn(false)
    }
  }
}

async function runCopyCrashOpsDiagnostics(
  summary: CrashOpsDiagnosticsSummary | null,
  mountedRef: React.RefObject<boolean>,
  setCopying: (value: boolean) => void
): Promise<void> {
  setCopying(true)
  try {
    const copied = await copyRendererDiagnostics({ summary })
    if (!mountedRef.current) {
      return
    }
    if (copied) {
      toast.success(translate('crashOps.diagnosticsCopiedToast', 'Diagnostics copied to clipboard'))
    } else {
      toast.error(translate('crashOps.diagnosticsCopyFailed', 'Could not copy diagnostics'))
    }
  } finally {
    if (mountedRef.current) {
      setCopying(false)
    }
  }
}

async function runUploadLatestCrashOps(
  mountedRef: React.RefObject<boolean>,
  setUploading: (value: boolean) => void
): Promise<void> {
  const uploader = window.api?.crashReports?.uploadLatestCrashOps
  if (!uploader) {
    return
  }
  setUploading(true)
  try {
    const result = await uploader()
    if (!mountedRef.current) {
      return
    }
    if (result.ok) {
      toast.success(translate('crashOps.reportUploaded', 'Anonymous crash report sent'))
    } else {
      toast.error(translate('crashOps.reportUploadFailed', 'Could not send crash report'))
    }
  } catch {
    if (mountedRef.current) {
      toast.error(translate('crashOps.reportUploadFailed', 'Could not send crash report'))
    }
  } finally {
    if (mountedRef.current) {
      setUploading(false)
    }
  }
}

export function PrivacyCrashOpsSection({
  settings
}: PrivacyCrashOpsSectionProps): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [summary, setSummary] = useState<CrashOpsDiagnosticsSummary | null>(null)
  const [savingOptIn, setSavingOptIn] = useState(false)
  const [copying, setCopying] = useState(false)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    const reader = window.api?.crashReports?.getCrashOpsSummary
    if (!reader) {
      return
    }
    let stale = false
    void reader()
      .then((next) => {
        if (!stale && mountedRef.current) {
          setSummary(next)
        }
      })
      .catch(() => undefined)
    return () => {
      stale = true
    }
  }, [mountedRef])

  const crashReportsOptIn = settings.crashReportsOptIn === true

  const handleToggleOptIn = useCallback((): void => {
    if (savingOptIn) {
      return
    }
    void runToggleCrashReportsOptIn(!crashReportsOptIn, mountedRef, setSavingOptIn)
  }, [crashReportsOptIn, mountedRef, savingOptIn])

  const handleCopyDiagnostics = useCallback((): void => {
    void runCopyCrashOpsDiagnostics(summary, mountedRef, setCopying)
  }, [mountedRef, summary])

  const handleReportIssue = useCallback(
    async (event: React.MouseEvent<HTMLButtonElement>): Promise<void> => {
      const url = await buildRendererGitHubIssueUrl({ summary })
      openAppHttpLink(url, { event })
    },
    [summary]
  )

  const handleUploadLatest = useCallback((): void => {
    void runUploadLatestCrashOps(mountedRef, setUploading)
  }, [mountedRef])

  return (
    <>
      <div
        id={PRIVACY_SETTING_ANCHORS.crashReports}
        data-settings-row=""
        className="flex items-center justify-between gap-4 py-2"
      >
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4" />
            <Label>{t('crashOps.sendAnonymousCrashReports', 'Send anonymous crash reports')}</Label>
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'crashOps.sendAnonymousCrashReportsDescription',
              'Automatically send scrubbed crash reports (version, OS, error stack). Never includes prompts, secrets, or paths. Off by default.'
            )}
          </p>
        </div>
        <Switch
          checked={crashReportsOptIn}
          aria-label={t('crashOps.sendAnonymousCrashReports', 'Send anonymous crash reports')}
          disabled={savingOptIn}
          onCheckedChange={handleToggleOptIn}
        />
      </div>

      <div
        id={PRIVACY_SETTING_ANCHORS.quickDiagnostics}
        data-settings-row=""
        className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2"
      >
        <div className="flex min-w-0 grow basis-56 items-start gap-2.5">
          <div className="mt-0.5 text-muted-foreground">
            <Bug className="size-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <Label>
              {t('crashOps.quickDiagnosticsTitle', 'Quick diagnostics & issue reporting')}
            </Label>
            <p className="text-xs text-muted-foreground">
              {summary?.latestCrash
                ? t(
                    'crashOps.recentCrashDetected',
                    'Latest scrubbed crash: [{{role}}] {{errorName}}: {{errorMessage}}',
                    {
                      role: summary.latestCrash.role,
                      errorName: summary.latestCrash.errorName,
                      errorMessage: summary.latestCrash.errorMessage
                    }
                  )
                : t(
                    'crashOps.quickDiagnosticsDescription',
                    'Copy scrubbed version, OS, and mode details or open a prefilled GitHub issue.'
                  )}
            </p>
          </div>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={copying}
            onClick={handleCopyDiagnostics}
          >
            {copying ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Clipboard className="size-3.5" />
            )}
            {t('crashOps.copyDiagnostics', 'Copy diagnostics')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(event) => void handleReportIssue(event)}
          >
            <ExternalLink className="size-3.5" />
            {t('crashOps.reportIssue', 'Report issue')}
          </Button>
          {summary?.latestCrash && summary.uploadConfigured ? (
            <Button type="button" size="sm" disabled={uploading} onClick={handleUploadLatest}>
              {uploading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              {t('crashOps.sendReport', 'Send report')}
            </Button>
          ) : null}
        </div>
      </div>
    </>
  )
}
