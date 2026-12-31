import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import type { LookShadow, LookVersion } from '../../../../../shared/browser/saved-look/look-file'
import { LookNumber } from './LookNumber'
import { LookPartCaption, LookSection } from './LookPart'
import { colorValue, shadowStyle } from './look-style'

type Layer = LookShadow['layers'][number]

export function LookShadows({
  version,
  onChange
}: {
  version: LookVersion
  onChange: (shadows: LookVersion['shadows']) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <LookSection part="shadows" title={t('browser.savedLook.shadows', 'Shadows')}>
      {version.shadows.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('browser.savedLook.flat', 'No shadows. Everything sits flat.')}
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-3">
          {version.shadows.map((shadow) => (
            <li key={shadow.id} className="group/part min-w-0">
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={t('browser.savedLook.changeShadow', 'Change the {{name}} shadow', {
                      name: shadow.name
                    })}
                    className="flex h-24 w-full cursor-pointer items-center justify-center rounded-lg border border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    style={{ background: colorValue(version, 'page') }}
                  >
                    <span
                      aria-hidden="true"
                      className="h-10 w-16 rounded-md"
                      style={{
                        background: colorValue(version, 'surface') ?? colorValue(version, 'page'),
                        boxShadow: shadowStyle(shadow)
                      }}
                    />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-64">
                  <ShadowLayers
                    shadow={shadow}
                    onChange={(layers) =>
                      onChange(
                        version.shadows.map((other) =>
                          other.id === shadow.id ? { ...other, layers } : other
                        )
                      )
                    }
                  />
                </PopoverContent>
              </Popover>
              <LookPartCaption part={`shadows.${shadow.id}`} name={shadow.name} className="mt-1" />
            </li>
          ))}
        </ul>
      )}
    </LookSection>
  )
}

function ShadowLayers({
  shadow,
  onChange
}: {
  shadow: LookShadow
  onChange: (layers: Layer[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  const fields: { key: 'y' | 'blur' | 'spread'; label: string; min: number; max: number }[] = [
    { key: 'y', label: t('browser.savedLook.drop', 'Drop'), min: -200, max: 200 },
    { key: 'blur', label: t('browser.savedLook.blur', 'Blur'), min: 0, max: 300 },
    { key: 'spread', label: t('browser.savedLook.spread', 'Spread'), min: -200, max: 200 }
  ]
  return (
    <ol className="flex flex-col gap-3 p-3">
      {shadow.layers.map((layer, at) => {
        const update = (change: Partial<Layer>): void =>
          onChange(
            shadow.layers.map((other, index) => (index === at ? { ...other, ...change } : other))
          )
        return (
          <li key={at} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1.5 text-xs">
            {fields.map(({ key, label, min, max }) => (
              <ShadowField key={key} label={label}>
                <LookNumber
                  label={label}
                  value={layer[key]}
                  min={min}
                  max={max}
                  onChange={(value) => update({ [key]: value })}
                />
              </ShadowField>
            ))}
            <ShadowField label={t('browser.savedLook.strength', 'Strength %')}>
              <LookNumber
                label={t('browser.savedLook.strength', 'Strength %')}
                value={Math.round(layer.opacity * 100)}
                min={0}
                max={100}
                onChange={(value) => update({ opacity: value / 100 })}
              />
            </ShadowField>
          </li>
        )
      })}
    </ol>
  )
}

function ShadowField({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <>
      <span aria-hidden="true">{label}</span>
      {children}
    </>
  )
}
