import type React from 'react'
import { useRef } from 'react'
import { Lock, LockOpen, Pipette, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { DESIGN_LAYOUTS } from '../../../../../shared/studio/design/design-layouts'
import {
  DESIGN_FORMATS,
  DESIGN_PALETTES,
  DESIGN_TREATMENTS,
  DESIGN_TYPEFACES,
  type DesignPalette,
  type DesignPart,
  type DesignRecipe
} from '../../../../../shared/studio/design/design-recipe'
import { SettingsSegmentedControl } from '../../settings/form-controls/SettingsFormControls'
import { DESIGN_PICTURES, pictureToDataUrl } from './design-assets'
import { DesignLayoutThumb } from './DesignLayoutThumb'

type ControlsProps = {
  recipe: DesignRecipe
  locked: ReadonlySet<DesignPart>
  edit: (patch: Partial<DesignRecipe>) => void
  toggleLock: (part: DesignPart) => void
  readPageColors: (() => Promise<DesignPalette>) | null
}

function Section({
  title,
  part,
  locked,
  toggleLock,
  children
}: {
  title: string
  part?: DesignPart
  locked: ReadonlySet<DesignPart>
  toggleLock: (part: DesignPart) => void
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const kept = part !== undefined && locked.has(part)
  return (
    <section className="flex flex-col gap-2 border-b border-border px-3 py-3">
      <header className="flex h-6 items-center justify-between">
        <h3 className="text-xs font-medium text-foreground">{title}</h3>
        {part ? (
          <Button
            type="button"
            variant={kept ? 'secondary' : 'ghost-muted'}
            size="icon-xs"
            aria-pressed={kept}
            aria-label={t('perient.design.keep', 'Keep {{part}} when shuffling', { part: title })}
            title={t('perient.design.keep', 'Keep {{part}} when shuffling', { part: title })}
            onClick={() => toggleLock(part)}
          >
            {kept ? <Lock /> : <LockOpen />}
          </Button>
        ) : null}
      </header>
      {children}
    </section>
  )
}

const ringed = (on: boolean): string =>
  cn(
    'cursor-pointer outline-offset-2 focus-visible:outline-2 focus-visible:outline-ring',
    on && 'ring-2 ring-primary ring-offset-1 ring-offset-card'
  )

export function DesignControls({
  recipe,
  locked,
  edit,
  toggleLock,
  readPageColors
}: ControlsProps): React.JSX.Element {
  const t = useTranslate()
  const file = useRef<HTMLInputElement>(null)
  const lock = { locked, toggleLock }
  const setPicture = (source: Blob | string): void => {
    void pictureToDataUrl(source).then(
      (picture) => edit({ picture, zoom: 100, offsetX: 50, offsetY: 50 }),
      () => toast.error(t('perient.design.pictureFailed', 'That picture could not be opened.'))
    )
  }
  const words = [
    { key: 'headline', label: t('perient.design.headline', 'Headline'), rows: 2 },
    { key: 'name', label: t('perient.design.name', 'Name'), rows: 1 },
    { key: 'intro', label: t('perient.design.intro', 'Intro'), rows: 2 },
    { key: 'details', label: t('perient.design.details', 'Details'), rows: 2 }
  ] as const
  const sliders = [
    { key: 'zoom', label: t('perient.design.zoom', 'Zoom'), min: 100, max: 300 },
    { key: 'offsetX', label: t('perient.design.across', 'Left and right'), min: 0, max: 100 },
    { key: 'offsetY', label: t('perient.design.down', 'Up and down'), min: 0, max: 100 }
  ] as const
  const switches = [
    { key: 'accentHeadline', label: t('perient.design.accentHeadline', 'Color the headline') },
    { key: 'grain', label: t('perient.design.grain', 'Film grain') },
    { key: 'showGrid', label: t('perient.design.showGrid', 'Show the grid') }
  ] as const
  const treatmentNames = {
    color: t('perient.design.treatment.color', 'Color'),
    mono: t('perient.design.treatment.mono', 'Gray'),
    duotone: t('perient.design.treatment.duotone', 'Duo'),
    halftone: t('perient.design.treatment.halftone', 'Dots')
  }
  const typefaceNames = {
    grotesk: t('perient.design.typeface.grotesk', 'Sans'),
    serif: t('perient.design.typeface.serif', 'Serif'),
    mono: t('perient.design.typeface.mono', 'Mono')
  }

  return (
    <div className="flex flex-col">
      <Section title={t('perient.design.words', 'Words')} {...lock}>
        {words.map(({ key, label, rows }) => (
          <label key={key} className="flex flex-col gap-1 text-xs text-muted-foreground">
            {label}
            <textarea
              rows={rows}
              value={recipe[key]}
              onChange={(event) => edit({ [key]: event.target.value })}
              className="scrollbar-sleek w-full resize-none rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground outline-none focus-visible:border-ring"
            />
          </label>
        ))}
      </Section>

      <Section title={t('perient.design.layout', 'Layout')} part="layout" {...lock}>
        <div className="grid grid-cols-6 gap-1.5">
          {DESIGN_LAYOUTS.map((layout) => (
            <button
              key={layout.id}
              type="button"
              title={layout.id}
              aria-label={layout.id}
              aria-pressed={recipe.layout === layout.id}
              className={cn('overflow-hidden rounded-sm', ringed(recipe.layout === layout.id))}
              onClick={() => edit({ layout: layout.id })}
            >
              <DesignLayoutThumb layout={layout} palette={recipe.palette} />
            </button>
          ))}
        </div>
        <SettingsSegmentedControl
          size="md"
          ariaLabel={t('perient.design.size', 'Size')}
          value={recipe.format}
          onChange={(format) => edit({ format })}
          options={DESIGN_FORMATS.map(({ id }) => ({ value: id, label: id }))}
        />
      </Section>

      <Section title={t('perient.design.colors', 'Colors')} part="palette" {...lock}>
        <div className="grid grid-cols-6 gap-2">
          {DESIGN_PALETTES.map((palette) => (
            <button
              key={palette.id}
              type="button"
              aria-label={palette.id}
              aria-pressed={recipe.palette.id === palette.id}
              className={cn(
                'aspect-square rounded-full border border-border',
                ringed(recipe.palette.id === palette.id)
              )}
              style={{
                background: `linear-gradient(135deg, ${palette.paper} 50%, ${palette.accent} 50%)`
              }}
              onClick={() => edit({ palette })}
            />
          ))}
        </div>
        {readPageColors ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() =>
              void readPageColors().then(
                (palette) => edit({ palette }),
                () =>
                  toast.error(
                    t(
                      'perient.design.pageColorsFailed',
                      'Open a page in this tab first, then try again.'
                    )
                  )
              )
            }
          >
            <Pipette />
            {t('perient.design.pageColors', 'Use the colors of this page')}
          </Button>
        ) : null}
        {switches.map(({ key, label }) => (
          <label
            key={key}
            className="flex items-center justify-between text-xs text-muted-foreground"
          >
            {label}
            <Switch checked={recipe[key]} onCheckedChange={(on) => edit({ [key]: on })} />
          </label>
        ))}
      </Section>

      <Section title={t('perient.design.type', 'Type')} part="typeface" {...lock}>
        <SettingsSegmentedControl
          size="md"
          ariaLabel={t('perient.design.type', 'Type')}
          value={recipe.typeface}
          onChange={(typeface) => edit({ typeface })}
          options={DESIGN_TYPEFACES.map((value) => ({ value, label: typefaceNames[value] }))}
        />
      </Section>

      <Section title={t('perient.design.picture', 'Picture')} part="picture" {...lock}>
        <div className="grid grid-cols-6 gap-1.5">
          {Object.entries(DESIGN_PICTURES).map(([name, url]) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              className={cn('aspect-square overflow-hidden rounded-sm', ringed(false))}
              onClick={() => setPicture(url)}
            >
              <img src={url} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="xs"
            className="flex-1"
            onClick={() => file.current?.click()}
          >
            <Upload />
            {t('perient.design.upload', 'Your picture')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={!recipe.picture}
            onClick={() => edit({ picture: null })}
          >
            {t('perient.design.noPicture', 'None')}
          </Button>
        </div>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const [chosen] = event.target.files ?? []
            event.target.value = ''
            if (chosen) {
              setPicture(chosen)
            }
          }}
        />
        {recipe.picture ? (
          <>
            <SettingsSegmentedControl
              size="md"
              ariaLabel={t('perient.design.look', 'Look')}
              value={recipe.treatment}
              onChange={(treatment) => edit({ treatment })}
              options={DESIGN_TREATMENTS.map((value) => ({ value, label: treatmentNames[value] }))}
            />
            {sliders.map(({ key, label, min, max }) => (
              <div key={key} className="grid grid-cols-[7rem_1fr] items-center gap-2">
                <span className="text-xs text-muted-foreground">{label}</span>
                <Slider
                  min={min}
                  max={max}
                  value={[recipe[key]]}
                  thumbLabels={[label]}
                  onValueChange={([value]) => edit({ [key]: value })}
                />
              </div>
            ))}
          </>
        ) : null}
      </Section>
    </div>
  )
}
