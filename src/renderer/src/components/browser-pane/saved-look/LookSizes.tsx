import { useTranslate } from '@/i18n/use-translate'
import { PILL_CORNER, type LookVersion } from '../../../../../shared/browser/saved-look/look-file'
import { LookCommentButton } from './LookCommentButton'
import { LookNumber } from './LookNumber'
import { LookSection } from './LookPart'

type Sizes = LookVersion['spacing']

const withValue = (sizes: Sizes, id: string, value: number): Sizes =>
  sizes.map((size) => (size.id === id ? { ...size, value } : size))

export function LookSpacing({
  sizes,
  onChange
}: {
  sizes: Sizes
  onChange: (sizes: Sizes) => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = t('browser.savedLook.spacing', 'Spacing')
  return (
    <LookSection part="spacing" title={title}>
      <ul className="flex flex-col gap-1.5">
        {sizes.map(({ id, value }) => (
          <li key={id} className="group/part flex items-center gap-3">
            <LookNumber
              label={t('browser.savedLook.step', '{{group}} {{value}}', { group: title, value })}
              value={value}
              min={0}
              max={400}
              onChange={(next) => onChange(withValue(sizes, id, next))}
            />
            <span className="min-w-0 flex-1 overflow-hidden">
              <span
                aria-hidden="true"
                className="block h-3 rounded-xs bg-foreground/20"
                style={{ width: value }}
              />
            </span>
            <LookCommentButton part={`spacing.${id}`} label={`${title} ${value}`} />
          </li>
        ))}
      </ul>
    </LookSection>
  )
}

export function LookCorners({
  sizes,
  onChange
}: {
  sizes: Sizes
  onChange: (sizes: Sizes) => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = t('browser.savedLook.corners', 'Corners')
  return (
    <LookSection part="corners" title={title}>
      {sizes.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t('browser.savedLook.square', 'Everything is square.')}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-4">
          {sizes.map(({ id, value }) => (
            <li key={id} className="group/part flex w-16 flex-col items-start gap-1.5">
              <span
                aria-hidden="true"
                className="size-14 border-t-2 border-l-2 border-foreground/50 bg-foreground/5"
                style={{ borderTopLeftRadius: Math.min(value, 56) }}
              />
              <LookNumber
                label={t('browser.savedLook.step', '{{group}} {{value}}', { group: title, value })}
                value={value}
                min={0}
                max={PILL_CORNER}
                onChange={(next) => onChange(withValue(sizes, id, next))}
              />
              <LookCommentButton part={`corners.${id}`} label={`${title} ${value}`} />
            </li>
          ))}
        </ul>
      )}
    </LookSection>
  )
}
