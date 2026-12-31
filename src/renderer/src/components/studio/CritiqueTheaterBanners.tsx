// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { AlertTriangle, CheckCircle2, Info, OctagonX } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { CritiqueState } from '../../../../shared/studio'

export type CritiqueDispatchNotice =
  | { status: 'sent'; targetLabel: string; withScreenshot: boolean }
  | { status: 'copied' }
  | { status: 'failed'; message: string }

export function CritiqueDispatchBanner({
  notice
}: {
  notice: CritiqueDispatchNotice
}): React.JSX.Element {
  const t = useTranslate()
  if (notice.status === 'sent') {
    const title = notice.withScreenshot
      ? t('perient.studio.critique.sentWithShotTitle', 'Sent to {{target}} with screenshot', {
          target: notice.targetLabel
        })
      : t('perient.studio.critique.sentTitle', 'Sent to {{target}}', {
          target: notice.targetLabel
        })
    return (
      <div className="studio-banner flex flex-col gap-1 text-left" data-phase="pending">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <CheckCircle2 className="size-3.5 shrink-0 text-primary" />
          <span>{title}</span>
        </div>
        <p className="text-muted-foreground">
          {t(
            'ceruden.studio.critique.sentDetail',
            'Paste or apply the agent reply below to populate live 5-lane scores, must-fix items, and consensus verdicts.'
          )}
        </p>
      </div>
    )
  }
  if (notice.status === 'copied') {
    return (
      <div className="studio-banner flex flex-col gap-1 text-left" data-phase="pending">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <Info className="size-3.5 shrink-0 text-primary" />
          <span>{t('perient.studio.critique.copiedTitle', 'Copied to clipboard')}</span>
        </div>
        <p className="text-muted-foreground">
          {t(
            'perient.studio.critique.copiedDetail',
            'No active agent session was available. Paste the 5-lane brief into any agent thread to run the critique.'
          )}
        </p>
      </div>
    )
  }
  return (
    <div className="studio-banner flex flex-col gap-1 text-left" data-phase="failed">
      <div className="flex items-center gap-1.5 font-semibold text-foreground">
        <OctagonX className="size-3.5 shrink-0 text-destructive" />
        <span>{t('perient.studio.critique.dispatchFailedTitle', 'Could not start critique')}</span>
      </div>
      <p className="text-muted-foreground">{notice.message}</p>
    </div>
  )
}

export function TerminalBanner({ state }: { state: CritiqueState }): React.JSX.Element | null {
  const t = useTranslate()
  if (state.phase === 'idle' || state.phase === 'running') {
    return null
  }
  if (state.phase === 'shipped') {
    const status = state.final.status
    const isShipped = status === 'shipped'
    const label =
      status === 'below_threshold'
        ? t('perient.studio.critique.phaseBelowThreshold', 'Below target')
        : status === 'timed_out'
          ? t('perient.studio.critique.phaseTimedOut', 'Timed out')
          : status === 'interrupted'
            ? t('perient.studio.critique.phaseInterrupted', 'Interrupted')
            : t('perient.studio.critique.phaseShipped', 'Shipped')
    return (
      <div className="studio-banner flex flex-col gap-1" data-phase={status}>
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          {isShipped ? (
            <CheckCircle2 className="size-3.5 text-status-success" />
          ) : (
            <AlertTriangle className="size-3.5 text-status-warning" />
          )}
          <span>{label}</span>
        </div>
        {state.final.summary ? (
          <p className="text-muted-foreground">{state.final.summary}</p>
        ) : null}
      </div>
    )
  }
  if (state.phase === 'interrupted') {
    const score = Number.isFinite(state.composite) ? state.composite.toFixed(1) : '0.0'
    return (
      <div className="studio-banner flex flex-col gap-1" data-phase="interrupted">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <AlertTriangle className="size-3.5 text-status-warning" />
          <span>{t('perient.studio.critique.phaseInterrupted', 'Interrupted')}</span>
        </div>
        <p className="text-muted-foreground">
          {t(
            'perient.studio.critique.interruptedDetail',
            'Stopped at round {{round}} ({{score}}).',
            { round: state.bestRound, score }
          )}
        </p>
      </div>
    )
  }
  if (state.phase === 'degraded') {
    return (
      <div className="studio-banner flex flex-col gap-1" data-phase="degraded">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <AlertTriangle className="size-3.5 text-status-warning" />
          <span>{t('perient.studio.critique.phaseDegraded', 'Degraded')}</span>
        </div>
        <p className="text-muted-foreground">{state.degraded.reason}</p>
      </div>
    )
  }
  return (
    <div className="studio-banner flex flex-col gap-1" data-phase="failed">
      <div className="flex items-center gap-1.5 font-semibold text-foreground">
        <OctagonX className="size-3.5 text-destructive" />
        <span>{t('perient.studio.critique.phaseFailed', 'Failed')}</span>
      </div>
      <p className="text-muted-foreground">{state.cause}</p>
    </div>
  )
}
