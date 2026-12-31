import type React from 'react'
import { AlertTriangle, Check, Sparkles, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { PlannedFile, RefusedEdit, SharedUse } from './plan-studio-save'
import { refusalText } from './refusal-text'
import type { SaveToCodeState, useSaveToCode } from './useSaveToCode'

export type StudioSaver = ReturnType<typeof useSaveToCode>

function FileDiff({ file }: { file: PlannedFile }): React.JSX.Element {
  return (
    <div className="shrink-0 overflow-hidden rounded-md border border-border bg-background">
      <div className="truncate border-b border-border px-2 py-1 font-mono text-2xs text-muted-foreground">
        {file.path}
      </div>
      <div className="max-h-40 overflow-y-auto scrollbar-sleek font-mono text-2xs leading-4">
        {file.diff.map((line, at) => {
          const added = line.kind === 'added'
          return (
            <div
              // A line's place is its identity: the diff never reorders.
              key={at}
              className={cn(
                'flex gap-1.5 px-2 py-1',
                added ? 'bg-[var(--diff-added-background)]' : 'bg-[var(--diff-removed-background)]'
              )}
            >
              <span className="shrink-0 select-none">{added ? '+' : '-'}</span>
              <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {line.before}
                <span
                  className={cn(
                    'rounded-sm font-semibold',
                    added ? 'bg-[var(--diff-added-gutter)]' : 'bg-[var(--diff-removed-gutter)]'
                  )}
                >
                  {line.changed}
                </span>
                {line.after}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SharedNote({ use }: { use: SharedUse }): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-foreground">
      <span className="font-semibold">
        {use.kind === 'component'
          ? t('ceruden.studio.save.usedInPlaces', 'Used in {{total}} places.', { total: use.count })
          : t('ceruden.studio.save.shownOnPage', 'Shown {{total}} times on this page.', {
              total: use.count
            })}
      </span>{' '}
      <span className="text-muted-foreground">
        {t('ceruden.studio.save.changesAll', 'Saving changes every {{name}}.', { name: use.name })}
      </span>
    </p>
  )
}

function Refusals({
  refused,
  onAskAgent
}: {
  refused: readonly RefusedEdit[]
  onAskAgent: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (refused.length === 0) {
    return null
  }
  return (
    <div className="flex flex-col gap-1.5">
      {refused.map((item) => (
        <p key={`${item.targetId}:${item.refusal.code}`} className="text-foreground">
          {item.label ? <span className="font-semibold">{item.label}: </span> : null}
          {refusalText(t, item.refusal)}
        </p>
      ))}
      <Button type="button" variant="outline" size="xs" className="self-start" onClick={onAskAgent}>
        <Sparkles />
        <span>{t('ceruden.studio.save.askAgent', 'Ask agent')}</span>
      </Button>
    </div>
  )
}

function cardTone(state: SaveToCodeState): string {
  return state.phase === 'saved' && state.refused.length === 0 && state.page !== 'differs'
    ? 'shipped'
    : state.phase === 'refused' || state.phase === 'undo-refused' || state.phase === 'saved'
      ? 'degraded'
      : 'pending'
}

/** What Save to code is about to do, did, or would not do. */
export function SaveToCodeCard({
  saver,
  onAskAgent
}: {
  saver: StudioSaver
  onAskAgent: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const { state } = saver
  if (state.phase === 'idle' || state.phase === 'working') {
    return null
  }
  const heading =
    state.phase === 'confirm'
      ? t('ceruden.studio.save.confirmTitle', 'Check before saving')
      : state.phase === 'refused'
        ? t('ceruden.studio.save.refusedTitle', 'Not saved')
        : state.phase === 'saved'
          ? t('ceruden.studio.save.savedTitle', 'Saved to code')
          : state.phase === 'undone'
            ? t('ceruden.studio.save.undoneTitle', 'Undone')
            : t('ceruden.studio.save.undoRefusedTitle', 'Not undone')
  return (
    <div
      className="studio-banner flex max-h-80 w-full min-w-0 flex-col gap-2 overflow-auto scrollbar-sleek"
      data-phase={cardTone(state)}
      data-save-phase={state.phase}
      role="status"
    >
      <div className="flex items-center gap-1.5">
        {state.phase === 'saved' || state.phase === 'undone' ? (
          <Check className="size-3.5" />
        ) : (
          <AlertTriangle className="size-3.5" />
        )}
        <span className="flex-1 font-semibold text-foreground">{heading}</span>
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          aria-label={t('ceruden.studio.save.dismiss', 'Close')}
          onClick={saver.dismiss}
        >
          <X />
        </Button>
      </div>

      {state.phase === 'confirm'
        ? state.shared.map((use) => <SharedNote key={`${use.kind}:${use.name}`} use={use} />)
        : null}
      {state.phase === 'saved' && state.page === 'differs' ? (
        <p className="text-foreground">
          {t(
            'ceruden.studio.save.pageDiffers',
            'The page now looks different from your preview. Another style may win over this one.'
          )}
        </p>
      ) : null}
      {state.phase === 'saved' && state.page === 'waiting' ? (
        <p className="text-foreground">
          {t(
            'ceruden.studio.save.pageWaiting',
            'The page has not updated yet, so you still see the preview. Check that its dev server is running.'
          )}
        </p>
      ) : null}
      {state.phase === 'undone' ? (
        <p className="text-muted-foreground">
          {t('ceruden.studio.save.undoneBody', '{{files}} is back to how it was.', {
            files: state.files.map((file) => file.path).join(', ')
          })}
        </p>
      ) : null}
      {state.phase === 'undo-refused' ? (
        <p className="text-foreground">
          {t(
            'ceruden.studio.save.undoRefusedBody',
            '{{files}} changed after you saved, so it was left as it is.',
            { files: state.kept.join(', ') }
          )}
        </p>
      ) : null}
      {state.phase === 'confirm' || state.phase === 'saved'
        ? state.files.map((file) => <FileDiff key={file.path} file={file} />)
        : null}
      {state.phase === 'confirm' || state.phase === 'saved' || state.phase === 'refused' ? (
        <Refusals refused={state.refused} onAskAgent={onAskAgent} />
      ) : null}

      {state.phase === 'confirm' ? (
        <div className="flex justify-end gap-1.5">
          <Button type="button" variant="ghost" size="xs" onClick={saver.dismiss}>
            {t('ceruden.studio.save.cancel', 'Cancel')}
          </Button>
          <Button type="button" size="xs" onClick={() => void saver.write(state)}>
            {t('ceruden.studio.save.confirm', 'Save')}
          </Button>
        </div>
      ) : null}
      {state.phase === 'saved' ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          className="self-end"
          onClick={() => void saver.undo(state.files)}
        >
          <Undo2 />
          <span>{t('ceruden.studio.save.undo', 'Undo')}</span>
        </Button>
      ) : null}
    </div>
  )
}
