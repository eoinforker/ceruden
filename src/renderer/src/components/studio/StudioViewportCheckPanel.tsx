import type React from 'react'
import { useCallback, useState, type RefObject } from 'react'
import { CheckCircle2, Eye, Loader2, MonitorSmartphone, Send, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { toast } from 'sonner'
import { isShowingPageError } from '../browser-pane/page-error/use-page-error'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  buildLayoutDefectDetectorScript,
  formatLayoutDefectsForAgent,
  markVisualVerificationSeenByModel,
  MULTI_VIEWPORT_TARGETS,
  parseLayoutDefectScriptResult,
  recordViewportCapture,
  type LayoutDefectReport,
  type StudioViewportPreset,
  type VerificationViewportKey,
  type VisualVerificationState
} from '../../../../shared/studio'

export type StudioViewportCheckPanelProps = {
  pageUrl: string
  currentViewport: StudioViewportPreset
  webviewRef: RefObject<Electron.WebviewTag | null>
  verificationState: VisualVerificationState
  onVerificationChange: (next: VisualVerificationState) => void
  onSelectViewport: (preset: StudioViewportPreset) => void
  onSendReportToAgent?: (markdown: string) => Promise<boolean>
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/** 1-click 1440/820/390 multi-viewport verification sweep with defect badges and model-seen tracking. */
export function StudioViewportCheckPanel({
  pageUrl,
  currentViewport,
  webviewRef,
  verificationState,
  onVerificationChange,
  onSelectViewport,
  onSendReportToAgent
}: StudioViewportCheckPanelProps): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [sweeping, setSweeping] = useState(false)
  const [sending, setSending] = useState(false)

  const scanViewport = useCallback(
    async (
      preset: VerificationViewportKey,
      baseState: VisualVerificationState
    ): Promise<VisualVerificationState> => {
      onSelectViewport(preset)
      await waitMs(180)
      if (!mountedRef.current) {
        return baseState
      }
      const webview = webviewRef.current
      if (!webview || typeof webview.executeJavaScript !== 'function') {
        return baseState
      }
      try {
        const script = buildLayoutDefectDetectorScript({
          settleAnimations: true,
          waitForFonts: true
        })
        const raw: unknown = await webview.executeJavaScript(script, false)
        const report = parseLayoutDefectScriptResult(raw, preset)
        return report ? recordViewportCapture(baseState, preset, report) : baseState
      } catch {
        return baseState
      }
    },
    [mountedRef, onSelectViewport, webviewRef]
  )

  const handleSweepAll = async (): Promise<void> => {
    if (sweeping) {
      return
    }
    if (await isShowingPageError(webviewRef.current)) {
      toast.info(
        t(
          'ceruden.studio.viewportCheck.pageBroken',
          'This page is showing an error. Fix it first, then check the sizes.'
        )
      )
      return
    }
    if (!mountedRef.current) {
      return
    }
    setSweeping(true)
    const previousViewport = currentViewport
    await runWithCleanup(
      async () => {
        let nextState = verificationState
        for (const target of MULTI_VIEWPORT_TARGETS) {
          if (!mountedRef.current) {
            return
          }
          nextState = await scanViewport(target.preset, nextState)
          if (mountedRef.current) {
            onVerificationChange(nextState)
          }
        }
      },
      () => {
        if (mountedRef.current) {
          onSelectViewport(previousViewport)
          setSweeping(false)
        }
      }
    )
  }

  const handleSendAndMarkSeen = async (): Promise<void> => {
    const reports = Object.values(verificationState.reports).filter((r): r is LayoutDefectReport =>
      Boolean(r)
    )
    if (reports.length === 0 || sending) {
      return
    }
    setSending(true)
    await runWithCleanup(
      async () => {
        const md = formatLayoutDefectsForAgent(reports, pageUrl)
        if (onSendReportToAgent) {
          const ok = await onSendReportToAgent(md).catch(() => false)
          if (ok && mountedRef.current) {
            onVerificationChange(markVisualVerificationSeenByModel(verificationState))
          }
        } else if (mountedRef.current) {
          onVerificationChange(markVisualVerificationSeenByModel(verificationState))
        }
      },
      () => {
        if (mountedRef.current) {
          setSending(false)
        }
      }
    )
  }

  const statusVariant =
    verificationState.status === 'seenByModel'
      ? 'success'
      : verificationState.status === 'captured'
        ? 'warning'
        : 'compactMuted'

  const statusLabel =
    verificationState.status === 'seenByModel'
      ? t('ceruden.studio.verify.seenByModel', 'Seen by model')
      : verificationState.status === 'captured'
        ? t('ceruden.studio.verify.capturedOnly', 'Captured · awaiting model')
        : t('ceruden.studio.verify.unverified', 'Unverified')

  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <MonitorSmartphone className="size-3.5 text-muted-foreground" />
          <span>{t('ceruden.studio.verify.title', 'Multi-Viewport Check')}</span>
        </div>
        <Badge variant={statusVariant}>{statusLabel}</Badge>
      </div>

      <p className="text-2xs text-muted-foreground">
        {t(
          'ceruden.studio.verify.subtitle',
          'Sweeps 1440 / 820 / 390 viewports after fonts settle to detect off-frame, clipped, and overlapping elements.'
        )}
      </p>

      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="default"
          size="xs"
          className="flex-1"
          disabled={sweeping}
          onClick={() => void handleSweepAll()}
        >
          {sweeping ? <Loader2 className="animate-spin" /> : <MonitorSmartphone />}
          <span>
            {sweeping
              ? t('ceruden.studio.verify.sweeping', 'Sweeping 1440 / 820 / 390…')
              : t('ceruden.studio.verify.sweepAll', 'Sweep 1440 / 820 / 390')}
          </span>
        </Button>
      </div>

      <div className="flex flex-col gap-1.5">
        {MULTI_VIEWPORT_TARGETS.map((target) => {
          const report = verificationState.reports[target.preset]
          const seen = verificationState.seenByModelViewports.includes(target.preset)
          const defectCount = report?.defects.length ?? 0
          return (
            <div
              key={target.preset}
              className="flex flex-col gap-1 rounded-md border border-border bg-background p-2"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="text-left text-2xs font-semibold text-foreground hover:underline"
                  onClick={() => onSelectViewport(target.preset)}
                >
                  {target.label}
                </button>
                <div className="flex items-center gap-1">
                  {report ? (
                    <Badge variant={defectCount > 0 ? 'destructive' : 'success'}>
                      {defectCount > 0
                        ? t('ceruden.studio.verify.defectCount', '{{count}} issues', {
                            count: defectCount
                          })
                        : t('ceruden.studio.verify.clean', 'Clean')}
                    </Badge>
                  ) : (
                    <Badge variant="compactMuted">
                      {t('ceruden.studio.verify.pending', 'Not run')}
                    </Badge>
                  )}
                  {seen ? <Eye className="size-3 text-status-success" /> : null}
                </div>
              </div>

              {report && report.defects.length > 0 ? (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {report.defects.slice(0, 4).map((defect) => (
                    <Badge key={defect.id} variant="warning">
                      {`${defect.kind}: ${defect.label}`}
                    </Badge>
                  ))}
                </div>
              ) : report ? (
                <div className="flex items-center gap-1 text-3xs text-muted-foreground">
                  <CheckCircle2 className="size-3 text-status-success" />
                  <span>
                    {t(
                      'ceruden.studio.verify.telemetry',
                      '{{scanned}} nodes · fonts {{fonts}} · {{settled}} animations settled',
                      {
                        scanned: report.telemetry.scannedElements,
                        fonts: report.telemetry.fontsReady ? 'ready' : 'pending',
                        settled: report.telemetry.settledAnimations
                      }
                    )}
                  </span>
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {verificationState.capturedViewports.length > 0 ? (
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="flex-1"
            disabled={sending}
            onClick={() => void handleSendAndMarkSeen()}
          >
            {verificationState.defectCount > 0 ? <ShieldAlert /> : <Send />}
            <span>
              {t('ceruden.studio.verify.sendToModel', 'Send report & mark seen by model')}
            </span>
          </Button>
        </div>
      ) : null}
    </div>
  )
}
