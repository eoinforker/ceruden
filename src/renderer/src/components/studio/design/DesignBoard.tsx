import type React from 'react'
import { useState } from 'react'
import {
  Bot,
  Download,
  LayoutGrid,
  Redo2,
  Rocket,
  Save,
  Shuffle,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { DESIGN_LAYOUTS } from '../../../../../shared/studio/design/design-layouts'
import {
  DESIGN_PALETTES,
  dealDesignWall,
  shuffleDesign,
  type DesignPalette,
  type DesignPart,
  type DesignRecipe
} from '../../../../../shared/studio/design/design-recipe'
import { DESIGN_PICTURES, pictureToDataUrl } from './design-assets'
import { downloadDesignPng } from './design-export'
import { DesignControls } from './DesignControls'
import { DesignPoster } from './DesignPoster'
import { useDesignHistory } from './use-design-history'
import { useDesignLibrary } from './use-design-library'

const LAYOUT_IDS = DESIGN_LAYOUTS.map(({ id }) => id)
const WALL_SIZE = 12

const FIRST_DESIGN: DesignRecipe = {
  layout: 'Ledge',
  format: '4:5',
  palette: DESIGN_PALETTES[3],
  typeface: 'grotesk',
  headline: 'Clear hierarchy',
  name: 'idyll',
  intro: 'Say the big thing first, then make room for the rest.',
  details: 'Issue 01\nSpring',
  picture: null,
  treatment: 'color',
  zoom: 100,
  offsetX: 50,
  offsetY: 50,
  accentHeadline: false,
  grain: false,
  showGrid: false
}

const isControl = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input,textarea,button,[role="slider"],[role="menu"]') !== null

const isTextEntry = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  target.closest('input,textarea,[contenteditable="true"]') !== null

function focusOnMount(section: HTMLElement | null): void {
  section?.focus({ preventScroll: true })
}

export type DesignBoardProps = {
  readPageColors: (() => Promise<DesignPalette>) | null
  onSendToAgent?: (recipe: DesignRecipe) => Promise<boolean>
  onBuildProject?: (recipe: DesignRecipe) => Promise<void>
  onClose: () => void
}

/** Words in, finished designs out: shuffle the look, keep the parts you like, then build it. */
export function DesignBoard({
  readPageColors,
  onSendToAgent,
  onBuildProject,
  onClose
}: DesignBoardProps): React.JSX.Element {
  const t = useTranslate()
  const { recipe, canUndo, canRedo, edit, replace, undo, redo } = useDesignHistory(FIRST_DESIGN)
  const [locked, setLocked] = useState<ReadonlySet<DesignPart>>(new Set())
  const [wall, setWall] = useState<{ id: string; option: DesignRecipe }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const library = useDesignLibrary(recipe, replace, () => {
    void pictureToDataUrl(DESIGN_PICTURES.pine)
      .then((picture) => replace({ ...FIRST_DESIGN, picture }))
      .catch(() => {})
  })

  const deal = (): DesignRecipe => shuffleDesign(recipe, LAYOUT_IDS, locked)
  const dealWall = (): void =>
    setWall(
      dealDesignWall(recipe, LAYOUT_IDS, locked, WALL_SIZE).map((option) => ({
        id: createNonSecureContextUuid(),
        option
      }))
    )
  const shuffle = (): void => (wall ? dealWall() : replace(deal()))
  const toggleLock = (part: DesignPart): void => {
    const next = new Set(locked)
    if (!next.delete(part)) {
      next.add(part)
    }
    setLocked(next)
  }
  const whileBusy = async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    await Promise.resolve()
      .then(work)
      .catch((error: unknown) =>
        toast.error(error instanceof Error ? error.message : String(error))
      )
    setBusy(false)
  }
  const exportPng = (scale: number): void =>
    void whileBusy(async () => {
      const file = await downloadDesignPng(recipe, scale)
      toast.success(t('perient.design.exported', 'Saved {{file}}', { file }))
    })

  return (
    <section
      aria-label={t('perient.design.title', 'Design')}
      tabIndex={-1}
      ref={focusOnMount}
      className="absolute inset-0 z-30 flex flex-col bg-background text-foreground outline-none"
      onKeyDown={(event) => {
        if (event.defaultPrevented) {
          return
        }
        if (event.key === 'Escape') {
          if (event.target instanceof HTMLElement && event.target.closest('[role="menu"]')) {
            return
          }
          event.preventDefault()
          if (wall) {
            setWall(null)
          } else {
            onClose()
          }
          return
        }
        const isMac = navigator.userAgent.includes('Mac')
        const mod = isMac ? event.metaKey : event.ctrlKey
        if (mod && !event.altKey && !isTextEntry(event.target)) {
          const key = event.key.toLowerCase()
          if (key === 'z') {
            event.preventDefault()
            if (event.shiftKey) {
              redo()
            } else {
              undo()
            }
            return
          }
          if (!isMac && key === 'y') {
            event.preventDefault()
            redo()
            return
          }
        }
        if (event.key === ' ' && !isControl(event.target)) {
          event.preventDefault()
          shuffle()
        }
      }}
    >
      <header className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
        <h2 className="text-sm font-medium">{t('perient.design.title', 'Design')}</h2>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busy}
            onClick={() => {
              void library.save().then((ok) => {
                if (ok) {
                  toast.success(t('perient.design.saved', 'Design saved'))
                } else {
                  toast.error(t('perient.design.saveFailed', 'Could not save design.'))
                }
              })
            }}
          >
            <Save />
            {t('perient.design.save', 'Save')}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="xs" disabled={busy}>
                <Download />
                {t('perient.design.export', 'Export')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {[1, 2, 3].map((scale) => (
                <DropdownMenuItem key={scale} onSelect={() => exportPng(scale)}>
                  {t('perient.design.exportPng', 'PNG at {{scale}}x', { scale })}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {onBuildProject ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() => void whileBusy(() => onBuildProject(recipe))}
            >
              <Rocket />
              {t('perient.design.project', 'Make a project')}
            </Button>
          ) : null}
          {onSendToAgent ? (
            <Button
              type="button"
              size="xs"
              disabled={busy}
              onClick={() => void whileBusy(() => onSendToAgent(recipe))}
            >
              <Bot />
              {t('perient.design.send', 'Build with an agent')}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={t('perient.design.close', 'Close design')}
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="w-72 shrink-0 border-r border-border bg-card">
          <ScrollArea className="h-full">
            <DesignControls
              recipe={recipe}
              locked={locked}
              edit={edit}
              toggleLock={toggleLock}
              readPageColors={readPageColors}
            />
            {library.saved.length > 0 ? (
              <section className="flex flex-col gap-2 px-3 py-3">
                <h3 className="text-xs font-medium">{t('perient.design.savedDesigns', 'Saved')}</h3>
                <div className="grid grid-cols-3 gap-2">
                  {library.saved.map(({ id, recipe: saved }) => (
                    <div key={id} className="group relative h-24">
                      <DesignPoster recipe={saved} title={saved.headline} />
                      <button
                        type="button"
                        aria-label={t('perient.design.openSaved', 'Open {{name}}', {
                          name: saved.headline
                        })}
                        className="absolute inset-0 cursor-pointer rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={() => replace(saved)}
                      />
                      <div className="absolute right-0 top-0 opacity-0 focus-within:opacity-100 group-hover:opacity-100">
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-xs"
                          aria-label={t('perient.design.deleteSaved', 'Delete {{name}}', {
                            name: saved.headline
                          })}
                          onClick={() => {
                            void library.remove(id).then((ok) => {
                              if (!ok) {
                                toast.error(
                                  t('perient.design.deleteFailed', 'Could not delete design.')
                                )
                              }
                            })
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </ScrollArea>
        </div>

        <div className="flex min-w-0 flex-1 flex-col bg-muted/40">
          {wall ? (
            <ScrollArea className="min-h-0 flex-1">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-5 p-6">
                {wall.map(({ id, option }, index) => (
                  <div key={id} className="relative h-60">
                    <DesignPoster recipe={option} title={option.layout} />
                    <button
                      type="button"
                      aria-label={t('perient.design.choose', 'Use version {{number}}', {
                        number: index + 1
                      })}
                      className="absolute inset-0 cursor-pointer rounded-md hover:ring-2 hover:ring-primary focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() => {
                        replace(option)
                        setWall(null)
                      }}
                    />
                  </div>
                ))}
              </div>
            </ScrollArea>
          ) : (
            <div className="min-h-0 flex-1 p-8">
              <DesignPoster recipe={recipe} title={recipe.headline} />
            </div>
          )}
          <footer className="flex h-12 shrink-0 items-center justify-between gap-2 border-t border-border bg-background px-3">
            <span className="truncate text-xs text-muted-foreground">
              {wall ? t('perient.design.wallHint', 'Pick one to work on it') : recipe.layout}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-sm"
                disabled={!canUndo}
                aria-label={t('perient.design.undo', 'Undo')}
                onClick={undo}
              >
                <Undo2 />
              </Button>
              <Button
                type="button"
                variant="ghost-muted"
                size="icon-sm"
                disabled={!canRedo}
                aria-label={t('perient.design.redo', 'Redo')}
                onClick={redo}
              >
                <Redo2 />
              </Button>
              <Button
                type="button"
                variant={wall ? 'secondary' : 'outline'}
                size="sm"
                aria-pressed={wall !== null}
                onClick={() => (wall ? setWall(null) : dealWall())}
              >
                <LayoutGrid />
                {t('perient.design.wall', 'See twelve')}
              </Button>
              <Button type="button" size="sm" onClick={shuffle}>
                <Shuffle />
                {t('perient.design.shuffle', 'Shuffle')}
                <ShortcutKeyCombo
                  keys={[t('perient.design.space', 'Space')]}
                  size="compact"
                  onFill
                />
              </Button>
            </div>
          </footer>
        </div>
      </div>
    </section>
  )
}
