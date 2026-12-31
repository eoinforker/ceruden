// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { useState } from 'react'
import { ClipboardPaste, Copy, Play, RotateCcw, Sparkles, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { CritiqueState } from '../../../../shared/studio'
import {
  CritiqueDispatchBanner,
  TerminalBanner,
  type CritiqueDispatchNotice
} from './CritiqueTheaterBanners'
import { PanelistCard, RoundDivider, ScoreTicker } from './CritiqueTheaterViews'
import type { CritiqueReplyApplyResult } from './useStudioCritiqueActions'
import './studio.css'

export type { CritiqueDispatchNotice }

export type CritiqueTheaterPanelProps = {
  state: CritiqueState
  hasActiveAgent?: boolean
  isStarting?: boolean
  dispatchNotice?: CritiqueDispatchNotice | null
  onInterrupt?: () => void
  onStartCritique?: () => void
  onResetCritique?: () => void
  onCopyCritiqueBrief?: () => void
  onApplyCritiqueReply?: (rawText: string) => CritiqueReplyApplyResult
}

function CritiqueReplyIngestBox({
  onApply
}: {
  onApply: (rawText: string) => CritiqueReplyApplyResult
}): React.JSX.Element {
  const t = useTranslate()
  const [replyDraft, setReplyDraft] = useState('')
  const handleApply = (): void => {
    const res = onApply(replyDraft)
    if (res.applied) {
      setReplyDraft('')
    }
  }
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-background p-2 text-left">
      <span className="text-3xs font-semibold text-muted-foreground uppercase">
        {t('ceruden.studio.critique.ingestHeading', 'Apply agent critique reply')}
      </span>
      <textarea
        rows={3}
        value={replyDraft}
        onChange={(ev) => setReplyDraft(ev.target.value)}
        placeholder={t(
          'ceruden.studio.critique.ingestPlaceholder',
          'Paste agent 5-lane Markdown or JSON scores (Designer, Engineer, Accessibility, Copy, Product)…'
        )}
        className="w-full resize-none rounded-md border border-border bg-card p-1.5 font-mono text-3xs text-foreground outline-none focus-visible:border-ring"
      />
      <Button
        type="button"
        variant="default"
        size="xs"
        className="w-full"
        disabled={!replyDraft.trim()}
        onClick={handleApply}
      >
        <ClipboardPaste />
        <span>{t('ceruden.studio.critique.applyReply', 'Parse & populate scores')}</span>
      </Button>
    </div>
  )
}

export function CritiqueTheaterPanel({
  state,
  hasActiveAgent,
  isStarting = false,
  dispatchNotice = null,
  onInterrupt,
  onStartCritique,
  onResetCritique,
  onCopyCritiqueBrief,
  onApplyCritiqueReply
}: CritiqueTheaterPanelProps): React.JSX.Element {
  const t = useTranslate()
  const [showIngest, setShowIngest] = useState(false)
  const missingAgent = hasActiveAgent === false
  const startDisabled = isStarting || missingAgent
  const startLabel = isStarting
    ? t('perient.studio.critique.starting', 'Sending…')
    : t('perient.studio.critique.start', 'Start critique')

  if (state.phase === 'idle') {
    const startButton = onStartCritique ? (
      <Button
        type="button"
        variant="default"
        size="xs"
        disabled={startDisabled}
        onClick={onStartCritique}
      >
        <Play />
        <span>{startLabel}</span>
      </Button>
    ) : null

    return (
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-5 py-8 text-center">
        <div className="flex size-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
          <Sparkles className="size-4" />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium text-foreground">
            {t('perient.studio.critique.idleTitle', 'Critique Theater')}
          </p>
          <p className="text-xs text-muted-foreground">
            {t(
              'ceruden.studio.critique.idleBody',
              'Five panelists (Designer, Engineer/Critic, Product/Brand, Accessibility, Copy) score the page across rounds.'
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {startButton && missingAgent ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex">{startButton}</span>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4}>
                {t(
                  'perient.studio.critique.noAgentTooltip',
                  'Open an active agent session in this workspace to send a critique.'
                )}
              </TooltipContent>
            </Tooltip>
          ) : (
            startButton
          )}
          {onCopyCritiqueBrief ? (
            <Button type="button" variant="outline" size="xs" onClick={onCopyCritiqueBrief}>
              <Copy />
              <span>{t('perient.studio.critique.copyBrief', 'Copy critique brief')}</span>
            </Button>
          ) : null}
          {onApplyCritiqueReply ? (
            <Button
              type="button"
              variant="ghost-muted"
              size="xs"
              onClick={() => setShowIngest((open) => !open)}
            >
              <ClipboardPaste />
              <span>{t('ceruden.studio.critique.pasteReplyBtn', 'Paste reply')}</span>
            </Button>
          ) : null}
        </div>
        {missingAgent && !dispatchNotice ? (
          <p className="max-w-[240px] text-2xs text-muted-foreground">
            {t(
              'perient.studio.critique.noAgentHint',
              'No active agent session in this workspace. Open an agent chat or terminal, or copy the brief.'
            )}
          </p>
        ) : null}
        {dispatchNotice ? (
          <div className="w-full max-w-[260px]">
            <CritiqueDispatchBanner notice={dispatchNotice} />
          </div>
        ) : null}
        {onApplyCritiqueReply && (showIngest || dispatchNotice?.status === 'copied') ? (
          <div className="w-full max-w-[260px]">
            <CritiqueReplyIngestBox onApply={onApplyCritiqueReply} />
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <span className="text-xs font-semibold text-foreground">
          {t('perient.studio.critique.headerTitle', 'Design Jury')}
        </span>
        <div className="flex items-center gap-1">
          {onApplyCritiqueReply ? (
            <Button
              type="button"
              variant="ghost-muted"
              size="xs"
              onClick={() => setShowIngest((open) => !open)}
            >
              <ClipboardPaste />
              <span>{t('ceruden.studio.critique.pasteReplyShort', 'Apply reply')}</span>
            </Button>
          ) : null}
          {state.phase === 'running' && onInterrupt ? (
            <Button type="button" variant="destructive-chip" size="xs" onClick={onInterrupt}>
              <Square />
              <span>{t('perient.studio.critique.interrupt', 'Interrupt')}</span>
            </Button>
          ) : null}
          {state.phase !== 'running' && onResetCritique ? (
            <Button type="button" variant="ghost-muted" size="xs" onClick={onResetCritique}>
              <RotateCcw />
              <span>{t('perient.studio.critique.newRun', 'New critique')}</span>
            </Button>
          ) : null}
        </div>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-2.5 p-3">
          <ScoreTicker
            rounds={state.rounds}
            threshold={state.config.threshold}
            scale={state.config.scale}
          />
          <TerminalBanner state={state} />
          {state.phase === 'running' && state.rounds.length === 0 && dispatchNotice ? (
            <CritiqueDispatchBanner notice={dispatchNotice} />
          ) : null}
          {onApplyCritiqueReply &&
          (showIngest || (state.phase === 'running' && state.rounds.length === 0)) ? (
            <CritiqueReplyIngestBox onApply={onApplyCritiqueReply} />
          ) : null}
          {state.rounds.map((round) => {
            const isActiveRound = state.phase === 'running' && state.activeRound === round.n
            const hasPanelists = Object.keys(round.panelists).length > 0
            return (
              <div key={round.n} className="flex flex-col gap-1.5">
                <RoundDivider
                  round={round.n}
                  total={state.config.maxRounds}
                  composite={round.composite}
                  threshold={state.config.threshold}
                  scale={state.config.scale}
                />
                {isActiveRound || hasPanelists
                  ? Array.from(new Set(state.config.cast)).map((role) => (
                      <PanelistCard
                        key={`${round.n}-${role}`}
                        role={role}
                        view={
                          Object.hasOwn(round.panelists, role) ? round.panelists[role] : undefined
                        }
                        active={isActiveRound && state.activePanelist === role}
                        scale={state.config.scale}
                      />
                    ))
                  : null}
              </div>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}
