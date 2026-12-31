import type React from 'react'
import { useMemo, useState } from 'react'
import { Bot, Camera, Redo2, SplitSquareHorizontal, Undo2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  buildBeforeAfterSummary,
  buildRuntimeOverridesCss,
  buildSourcePatchDiff,
  type ManualEditPatch,
  type StudioSnapshotStack
} from '../../../../shared/studio'
import { describeStudioElementSources } from './studio-element-sources'
import './ceruden-studio-panels.css'

export type StudioBeforeAfterSliderProps = {
  browserPageId: string
  pageUrl: string
  patches: readonly ManualEditPatch[]
  snapshotStack: StudioSnapshotStack
  onCaptureSnapshot: (label: string) => void
  onUndoSnapshot: () => void
  onRedoSnapshot: () => void
  onSendToAgent: (brief: string) => Promise<boolean>
}

/** Interactive Before/After split-handle visual comparison + snapshot bar. */
export function StudioBeforeAfterSlider({
  browserPageId,
  pageUrl,
  patches,
  snapshotStack,
  onCaptureSnapshot,
  onUndoSnapshot,
  onRedoSnapshot,
  onSendToAgent
}: StudioBeforeAfterSliderProps): React.JSX.Element {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [splitPct, setSplitPct] = useState(50)
  const [sending, setSending] = useState(false)

  const diffBundle = useMemo(() => buildSourcePatchDiff(patches, { pageUrl }), [pageUrl, patches])
  const liveSnapshot = useMemo(
    () => ({
      id: 'live',
      label: t('ceruden.studio.beforeAfter.afterLabel', 'After (live)'),
      createdAt: 0,
      patches: [...patches],
      overridesCss: buildRuntimeOverridesCss(patches),
      beforeImageUrl: snapshotStack.present?.beforeImageUrl ?? null,
      afterImageUrl: snapshotStack.present?.afterImageUrl ?? null
    }),
    [patches, snapshotStack.present?.afterImageUrl, snapshotStack.present?.beforeImageUrl, t]
  )

  const beforeSnapshot = snapshotStack.past.at(-1) ?? snapshotStack.present
  const summary = useMemo(
    () => buildBeforeAfterSummary(beforeSnapshot, liveSnapshot),
    [beforeSnapshot, liveSnapshot]
  )

  const handleAskAgent = async (): Promise<void> => {
    if (sending || diffBundle.patchCount === 0) {
      return
    }
    setSending(true)
    await runWithCleanup(
      async () => {
        const brief = [
          '## Ceruden Studio edits to write into the source',
          `Page: ${pageUrl || 'current page'}`,
          diffBundle.suggestedTailwindClasses.length > 0
            ? `Suggested Tailwind classes: \`${diffBundle.suggestedTailwindClasses.join(' ')}\``
            : '',
          await describeStudioElementSources(browserPageId, patches, []),
          `\`\`\`diff\n${diffBundle.combinedUnifiedDiff}\n\`\`\``
        ]
          .filter(Boolean)
          .join('\n\n')
        await onSendToAgent(brief)
      },
      () => {
        if (mountedRef.current) {
          setSending(false)
        }
      }
    ).catch(() => {})
  }

  const snapshotCount = snapshotStack.past.length + (snapshotStack.present ? 1 : 0)

  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <SplitSquareHorizontal className="size-3.5 text-muted-foreground" />
          <span>{t('ceruden.studio.beforeAfter.title', 'Before / After & Patch')}</span>
        </div>
        <Badge variant="compactOutline">
          {t('ceruden.studio.beforeAfter.snapshotsCount', '{{count}} snapshots', {
            count: snapshotCount
          })}
        </Badge>
      </div>

      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="flex-1"
          onClick={() =>
            onCaptureSnapshot(
              t('ceruden.studio.beforeAfter.snapshotLabel', 'Pass {{n}}', { n: snapshotCount + 1 })
            )
          }
        >
          <Camera />
          <span>{t('ceruden.studio.beforeAfter.saveSnapshot', 'Save snapshot')}</span>
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          disabled={snapshotStack.past.length === 0}
          aria-label={t('ceruden.studio.beforeAfter.undoSnapshot', 'Undo visual snapshot')}
          onClick={onUndoSnapshot}
        >
          <Undo2 />
        </Button>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          disabled={snapshotStack.future.length === 0}
          aria-label={t('ceruden.studio.beforeAfter.redoSnapshot', 'Redo visual snapshot')}
          onClick={onRedoSnapshot}
        >
          <Redo2 />
        </Button>
      </div>

      <div className="ceruden-compare-stage">
        <div className="grid grid-cols-2 divide-x divide-border text-2xs">
          <div
            className="flex flex-col gap-1 p-2"
            style={{ opacity: Math.max(0.25, splitPct / 100) }}
          >
            <span className="font-semibold text-muted-foreground uppercase">
              {summary.beforeLabel}
            </span>
            <p className="font-mono text-3xs text-muted-foreground">
              {beforeSnapshot?.overridesCss
                ? t('ceruden.studio.beforeAfter.savedEdits', '{{count}} saved edits', {
                    count: beforeSnapshot.patches.length
                  })
                : t('ceruden.studio.beforeAfter.originalBaseline', 'Unmodified baseline')}
            </p>
          </div>
          <div
            className="flex flex-col gap-1 p-2"
            style={{ opacity: Math.max(0.25, (100 - splitPct) / 100) }}
          >
            <span className="font-semibold text-foreground uppercase">{summary.afterLabel}</span>
            <p className="font-mono text-3xs text-foreground">
              {t('ceruden.studio.beforeAfter.deltaSummary', '{{styles}} styles · {{texts}} copy', {
                styles: summary.styleChangeCount,
                texts: summary.textChangeCount
              })}
            </p>
          </div>
        </div>
        <div className="ceruden-compare-divider" style={{ left: `${splitPct}%` }} />
      </div>

      <label className="flex items-center gap-2 text-3xs text-muted-foreground">
        <span>{t('ceruden.studio.beforeAfter.splitHandle', 'Split')}</span>
        <input
          type="range"
          min={5}
          max={95}
          value={splitPct}
          aria-label={t(
            'ceruden.studio.beforeAfter.splitSliderAria',
            'Before and after split handle'
          )}
          onChange={(ev) => setSplitPct(Number(ev.target.value))}
          className="h-1 flex-1 accent-primary"
        />
        <span className="font-mono tabular-nums">{`${splitPct}%`}</span>
      </label>

      {diffBundle.suggestedTailwindClasses.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {diffBundle.suggestedTailwindClasses.slice(0, 8).map((cls) => (
            <Badge key={cls} variant="compactSubtle">
              {cls}
            </Badge>
          ))}
        </div>
      ) : null}

      {diffBundle.combinedUnifiedDiff ? (
        <pre className="scrollbar-sleek max-h-32 overflow-auto rounded-md border border-border bg-muted p-2 font-mono text-3xs text-foreground">
          {diffBundle.combinedUnifiedDiff}
        </pre>
      ) : (
        <p className="text-2xs text-muted-foreground">
          {t(
            'ceruden.studio.beforeAfter.empty',
            'Edit any element styles or copy to preview deterministic CSS/Tailwind source patches.'
          )}
        </p>
      )}

      <Button
        type="button"
        variant="default"
        size="xs"
        className="w-full"
        disabled={sending || diffBundle.patchCount === 0}
        onClick={() => void handleAskAgent()}
      >
        <Bot />
        <span>{t('ceruden.studio.save.askAgent', 'Ask agent')}</span>
      </Button>
    </div>
  )
}
