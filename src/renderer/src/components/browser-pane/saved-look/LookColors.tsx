import { ColorPicker } from '@/components/ui/color-picker'
import { useTranslate } from '@/i18n/use-translate'
import { contrastRatio, hexToRgb } from '../../../../../shared/color/rgba-contrast'
import type { LookVersion } from '../../../../../shared/browser/saved-look/look-file'
import { LookPartCaption, LookSection } from './LookPart'
import { colorValue } from './look-style'

/** The color each ink is read against, for the contrast shown under it. */
const GROUND: Readonly<Record<string, string>> = { text: 'page', muted: 'page', onAccent: 'accent' }

export function LookColors({
  version,
  onChange
}: {
  version: LookVersion
  onChange: (colors: LookVersion['colors']) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <LookSection part="colors" title={t('browser.savedLook.colors', 'Colors')}>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-x-3 gap-y-4">
        {version.colors.map((color) => {
          const ground = colorValue(version, GROUND[color.id] ?? null)
          const detail = ground
            ? t('browser.savedLook.contrast', '{{ratio}}:1 contrast', {
                ratio: contrastRatio(hexToRgb(color.value), hexToRgb(ground)).toFixed(1)
              })
            : color.uses
              ? t('browser.savedLook.uses', 'Used {{count}} times', {
                  count: color.uses,
                  defaultValue_one: 'Used once'
                })
              : ''
          return (
            <li key={color.id} className="group/part min-w-0">
              <ColorPicker
                label={color.name}
                value={color.value}
                onChange={(value) => {
                  if (value !== color.value) {
                    onChange(
                      version.colors.map((other) =>
                        other.id === color.id ? { ...other, value } : other
                      )
                    )
                  }
                }}
                trigger={
                  <button
                    type="button"
                    aria-label={t('browser.savedLook.changeColor', 'Change {{name}}', {
                      name: color.name
                    })}
                    className="block h-16 w-full cursor-pointer rounded-lg border border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    style={{ backgroundColor: color.value }}
                  />
                }
              />
              <LookPartCaption part={`colors.${color.id}`} name={color.name} className="mt-1" />
              <p className="truncate font-mono text-2xs text-muted-foreground">{color.value}</p>
              <p className="truncate text-2xs text-muted-foreground">{detail || '\u00a0'}</p>
            </li>
          )
        })}
      </ul>
    </LookSection>
  )
}
