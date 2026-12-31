// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { Badge } from '@/components/ui/badge'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  CRITIQUE_ROLE_WEIGHTS,
  type CritiquePanelistRole,
  type CritiquePanelistView,
  type CritiqueRound
} from '../../../../shared/studio'

function roleDisplayName(role: CritiquePanelistRole, t: Translate): string {
  switch (role) {
    case 'designer':
      return t('perient.studio.critique.roleDesigner', 'Designer')
    case 'critic':
      return t('perient.studio.critique.roleCritic', 'Critic')
    case 'brand':
      return t('perient.studio.critique.roleBrand', 'Brand')
    case 'a11y':
      return t('perient.studio.critique.roleA11y', 'Accessibility')
    case 'copy':
      return t('perient.studio.critique.roleCopy', 'Copy')
  }
}

export function ScoreTicker({
  rounds,
  threshold,
  scale
}: {
  rounds: readonly CritiqueRound[]
  threshold: number
  scale: number
}): React.JSX.Element {
  const t = useTranslate()
  const landed = rounds.filter(
    (round): round is CritiqueRound & { composite: number } =>
      typeof round.composite === 'number' && Number.isFinite(round.composite)
  )
  const latest = landed.at(-1)
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 10
  const safeThreshold = Number.isFinite(threshold) ? threshold : 0
  const thresholdPct = Math.max(0, Math.min(100, Math.round((safeThreshold / safeScale) * 100)))

  return (
    <div className="studio-ticker" role="status">
      <div className="studio-ticker-bars" aria-hidden="true">
        {landed.map((round) => {
          const heightPct = Math.max(
            10,
            Math.min(100, Math.round((round.composite / safeScale) * 100))
          )
          return (
            <span
              key={round.n}
              className="studio-ticker-bar"
              data-meets-threshold={round.composite >= safeThreshold ? 'true' : 'false'}
              style={{ height: `${heightPct}%` }}
            />
          )
        })}
        <span className="studio-ticker-threshold" style={{ bottom: `${thresholdPct}%` }} />
      </div>
      <div className="flex items-center justify-between gap-2 text-2xs tabular-nums">
        <span className="font-medium text-muted-foreground">
          {t('perient.studio.critique.composite', 'Composite')}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-semibold text-foreground">
            {latest ? `${latest.composite.toFixed(1)} / ${safeScale}` : '-'}
          </span>
          <span className="text-muted-foreground">
            {t('perient.studio.critique.threshold', 'Target {{value}}', {
              value: safeThreshold.toFixed(1)
            })}
          </span>
        </div>
      </div>
    </div>
  )
}

export function RoundDivider({
  round,
  total,
  composite,
  threshold,
  scale
}: {
  round: number
  total: number
  composite?: number
  threshold: number
  scale: number
}): React.JSX.Element {
  const t = useTranslate()
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 10
  const safeThreshold = Number.isFinite(threshold) ? threshold : 0
  const landed = typeof composite === 'number' && Number.isFinite(composite)
  return (
    <div className="flex items-center gap-2 py-1" role="separator">
      <span className="text-3xs font-semibold tracking-wider text-muted-foreground uppercase">
        {t('perient.studio.critique.roundLabel', 'Round {{round}} of {{total}}', { round, total })}
      </span>
      <span className="h-px flex-1 bg-border" />
      {landed ? (
        <Badge variant={composite >= safeThreshold ? 'success' : 'warning'} className="shrink-0">
          {`${composite.toFixed(1)}/${safeScale}`}
        </Badge>
      ) : (
        <Badge variant="compactMuted" className="shrink-0">
          {t('perient.studio.critique.inProgress', 'Live')}
        </Badge>
      )}
    </div>
  )
}

export function PanelistCard({
  role,
  view,
  active,
  scale
}: {
  role: CritiquePanelistRole
  view: CritiquePanelistView | undefined
  active: boolean
  scale: number
}): React.JSX.Element {
  const t = useTranslate()
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 10
  const weightPct = Math.round((CRITIQUE_ROLE_WEIGHTS[role] ?? 0) * 100)
  const weightLabel =
    weightPct > 0 ? `${weightPct}%` : t('perient.studio.critique.unweighted', 'Advisory')
  return (
    <div
      className="studio-panelist flex flex-col gap-1.5"
      data-role={role}
      data-active={active ? 'true' : 'false'}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-semibold text-foreground">
            {roleDisplayName(role, t)}
          </span>
          <span className="text-3xs text-muted-foreground tabular-nums">{weightLabel}</span>
        </div>
        <span className="text-2xs font-semibold text-foreground tabular-nums">
          {typeof view?.score === 'number' && Number.isFinite(view.score)
            ? `${view.score.toFixed(1)} / ${safeScale}`
            : active
              ? t('perient.studio.critique.scoring', 'Reviewing…')
              : '-'}
        </span>
      </div>

      {view?.verdict ? (
        <p className="text-2xs leading-snug text-muted-foreground">{view.verdict}</p>
      ) : null}

      {view && view.dims.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {view.dims
            .filter((dim) => Number.isFinite(dim.score))
            .map((dim) => (
              <Badge key={dim.name} variant="compactSubtle">
                {`${dim.name} ${dim.score.toFixed(1)}`}
              </Badge>
            ))}
        </div>
      ) : null}

      {view && view.mustFixes.length > 0 ? (
        <ul className="flex list-disc flex-col gap-0.5 pl-3 text-2xs text-foreground">
          {view.mustFixes.map((fix, idx) => (
            <li key={`${fix}-${idx}`}>{fix}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
