import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import { LookBoardHeader } from './LookBoardHeader'
import { LookColors } from './LookColors'
import { LookPieces } from './LookPieces'
import { LookShadows } from './LookShadows'
import { LookCorners, LookSpacing } from './LookSizes'
import { LookType } from './LookType'
import { LookCommentsContext, useLookComments } from './look-comments'
import { useLookDocument } from './use-look-document'

export type SavedLookBoardProps = {
  content: string
  file: Pick<OpenFile, 'id' | 'relativePath' | 'worktreeId'>
  onContentChange: (content: string) => void
  onSave: (content: string) => Promise<boolean>
}

/** A site's colors, type and key pieces as a board you can edit, comment on and hand to an agent. */
export default function SavedLookBoard({
  content,
  file,
  onContentChange,
  onSave
}: SavedLookBoardProps): React.JSX.Element {
  const t = useTranslate()
  const comments = useLookComments(file.id)
  const document = useLookDocument(content, onContentChange, onSave)
  if (document.look === null) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-1 p-6 text-center text-sm">
        <p>{t('browser.savedLook.unreadable', "This look can't be read.")}</p>
        <p className="font-mono text-xs text-muted-foreground">{document.problem}</p>
        <p className="text-xs text-muted-foreground">
          {t('browser.savedLook.openSource', 'Switch to Source above to fix the file.')}
        </p>
      </div>
    )
  }
  const { shown, edit, problem } = document
  const note = shown.by === 'agent' ? shown.note : undefined
  return (
    <LookCommentsContext.Provider value={comments}>
      <div className="@container flex h-full flex-col bg-background text-foreground">
        <LookBoardHeader
          document={document}
          path={file.relativePath}
          worktreeId={file.worktreeId}
        />
        {problem ? (
          <p role="status" className="shrink-0 border-b border-border bg-muted px-6 py-2 text-xs">
            {t(
              'browser.savedLook.waiting',
              "The newest change to this file can't be read yet, so this is the last one that could."
            )}{' '}
            <span className="font-mono text-muted-foreground">{problem}</span>
          </p>
        ) : null}
        <div
          inert={problem !== null}
          className={cn('scrollbar-sleek min-h-0 flex-1 overflow-y-auto', problem && 'opacity-60')}
        >
          <div className="mx-auto grid max-w-6xl items-start gap-x-12 gap-y-8 p-6 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
            <div className="flex min-w-0 flex-col gap-4 @3xl:sticky @3xl:top-6 @3xl:order-last">
              {note ? <p className="text-sm">{note}</p> : null}
              <LookPieces version={shown} onChange={(pieces) => edit({ pieces })} />
            </div>
            <div className="flex min-w-0 flex-col gap-10">
              <LookColors version={shown} onChange={(colors) => edit({ colors })} />
              <LookType version={shown} onChange={(type) => edit({ type })} />
              <div className="grid gap-x-8 gap-y-10 @xl:grid-cols-2">
                <LookSpacing sizes={shown.spacing} onChange={(spacing) => edit({ spacing })} />
                <LookCorners sizes={shown.corners} onChange={(corners) => edit({ corners })} />
              </div>
              <LookShadows version={shown} onChange={(shadows) => edit({ shadows })} />
            </div>
          </div>
        </div>
      </div>
    </LookCommentsContext.Provider>
  )
}
