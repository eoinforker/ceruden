import type React from 'react'
import { useEffect, useState } from 'react'
import { Check, Code2, FileCode2, RotateCcw, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { SaveToCodeCard, type StudioSaver } from './save-to-code/SaveToCodeCard'

/** Where edits go next: into the source files, onto the clipboard, or to an agent. */
export function ManualEditFooter({
  canResetElement,
  pendingEditCount,
  saver,
  onResetElement,
  onResetAll,
  onCopyCss,
  onCopyForAgent
}: {
  /** Null while no element is selected. */
  canResetElement: boolean | null
  pendingEditCount: number
  saver?: StudioSaver
  onResetElement: () => void
  onResetAll: () => void
  onCopyCss: () => Promise<boolean> | boolean
  onCopyForAgent: () => Promise<boolean> | boolean
}): React.JSX.Element {
  const t = useTranslate()
  const [copiedKind, setCopiedKind] = useState<'css' | 'agent' | null>(null)

  useEffect(() => {
    if (!copiedKind) {
      return
    }
    const timer = window.setTimeout(() => setCopiedKind(null), 1600)
    return () => window.clearTimeout(timer)
  }, [copiedKind])

  const triggerCopy = async (kind: 'css' | 'agent'): Promise<void> => {
    const ok = await (kind === 'css' ? onCopyCss() : onCopyForAgent())
    if (ok) {
      setCopiedKind(kind)
    }
  }

  return (
    <div className="studio-footer flex-col">
      {saver ? <SaveToCodeCard saver={saver} onAskAgent={() => void triggerCopy('agent')} /> : null}
      <div className="flex w-full items-center justify-between gap-1.5">
        {canResetElement === null ? (
          <span />
        ) : (
          <Button
            type="button"
            variant="ghost-muted"
            size="xs"
            disabled={!canResetElement}
            onClick={onResetElement}
          >
            <RotateCcw />
            <span>{t('perient.studio.edit.resetElement', 'Reset element')}</span>
          </Button>
        )}
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          disabled={pendingEditCount === 0}
          onClick={onResetAll}
        >
          <span>{t('perient.studio.edit.resetAll', 'Reset all')}</span>
        </Button>
      </div>
      {saver ? (
        <Button
          type="button"
          size="xs"
          className="w-full"
          disabled={
            pendingEditCount === 0 ||
            saver.state.phase === 'working' ||
            saver.state.phase === 'confirm'
          }
          onClick={() => void saver.save()}
        >
          <FileCode2 />
          <span>
            {saver.state.phase === 'working'
              ? t('ceruden.studio.save.working', 'Working…')
              : t('ceruden.studio.save.button', 'Save to code')}
          </span>
        </Button>
      ) : null}
      <div className="grid w-full grid-cols-2 gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={pendingEditCount === 0}
          onClick={() => void triggerCopy('css')}
        >
          {copiedKind === 'css' ? <Check /> : <Code2 />}
          <span>{t('perient.studio.edit.copyCss', 'Copy CSS')}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={pendingEditCount === 0}
          onClick={() => void triggerCopy('agent')}
        >
          {copiedKind === 'agent' ? <Check /> : <Sparkles />}
          <span>{t('ceruden.studio.save.askAgent', 'Ask agent')}</span>
        </Button>
      </div>
    </div>
  )
}
