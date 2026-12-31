import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import {
  LookFamily,
  type LookTypeStyle,
  type LookVersion
} from '../../../../../shared/browser/saved-look/look-file'
import { LookNumber } from './LookNumber'
import { LookPartCaption, LookSection } from './LookPart'
import { typeStyle } from './look-style'

/** Samples past this would push the rest of the board away; the number still says the real size. */
const LARGEST_SAMPLE = 56

export function LookType({
  version,
  onChange
}: {
  version: LookVersion
  onChange: (type: LookVersion['type']) => void
}): React.JSX.Element {
  const t = useTranslate()
  const sample = t('browser.savedLook.sample', 'Small steps, steady work')
  return (
    <LookSection part="type" title={t('browser.savedLook.type', 'Type')}>
      <ul className="flex flex-col divide-y divide-border border-y border-border">
        {version.type.map((style) => {
          const update = (change: Partial<LookTypeStyle>): void =>
            onChange(
              version.type.map((other) => (other.id === style.id ? { ...other, ...change } : other))
            )
          const name = (field: string): string => `${style.name}: ${field}`
          return (
            <li key={style.id} className="group/part flex flex-col gap-2 py-3">
              <LookPartCaption part={`type.${style.id}`} name={style.name} />
              <p
                className="truncate py-0.5"
                style={{
                  ...typeStyle(style),
                  fontSize: Math.min(style.size, LARGEST_SAMPLE),
                  lineHeight: Math.max(1.2, Math.min(style.lineHeight, 1.6))
                }}
              >
                {sample}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <FamilyField
                  label={name(t('browser.savedLook.family', 'Font'))}
                  value={style.family}
                  onChange={(family) => update({ family })}
                />
                <LookNumber
                  label={name(t('browser.savedLook.size', 'Size'))}
                  caption={t('browser.savedLook.size', 'Size')}
                  value={style.size}
                  min={6}
                  max={200}
                  onChange={(size) => update({ size })}
                />
                <LookNumber
                  label={name(t('browser.savedLook.weight', 'Weight'))}
                  caption={t('browser.savedLook.weight', 'Weight')}
                  value={style.weight}
                  min={100}
                  max={900}
                  step={100}
                  onChange={(weight) => update({ weight })}
                />
                <LookNumber
                  label={name(t('browser.savedLook.lineHeight', 'Line height'))}
                  caption={t('browser.savedLook.lineHeight', 'Line height')}
                  value={style.lineHeight}
                  min={0.8}
                  max={3}
                  step={0.05}
                  onChange={(lineHeight) => update({ lineHeight })}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </LookSection>
  )
}

function FamilyField({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (family: string) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const valid = draft === null || LookFamily.safeParse(draft.trim()).success
  return (
    <Input
      density="compact"
      aria-label={label}
      title={label}
      aria-invalid={!valid}
      value={draft ?? value}
      className="w-40"
      onChange={(event) => {
        setDraft(event.target.value)
        const family = LookFamily.safeParse(event.target.value.trim())
        if (family.success) {
          onChange(family.data)
        }
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
