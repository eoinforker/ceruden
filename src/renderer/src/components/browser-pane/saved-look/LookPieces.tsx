import type { CSSProperties, ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { useTranslate } from '@/i18n/use-translate'
import type {
  LookPiece,
  LookPieceId,
  LookVersion
} from '../../../../../shared/browser/saved-look/look-file'
import { LookPartCaption } from './LookPart'
import { colorValue, pieceNames, pieceStyle, QUIET, textStyle } from './look-style'

/** The look's own pieces, drawn from its tokens with our words and markup. */
export function LookPieces({
  version,
  onChange
}: {
  version: LookVersion
  onChange: (pieces: LookVersion['pieces']) => void
}): React.JSX.Element {
  const t = useTranslate()
  const names = pieceNames(t)
  const { button, quietButton, field, card } = version.pieces
  const quiet = version.colors.some(({ id }) => id === 'muted') ? 'muted' : 'text'
  const cardFill = colorValue(version, card.fill) ?? colorValue(version, 'page')
  const inline: CSSProperties = { display: 'inline-block', whiteSpace: 'nowrap' }
  const stage = (id: LookPieceId, children: ReactNode): React.JSX.Element => (
    <figure key={id} className="group/part flex flex-col">
      <LookPartCaption part={`pieces.${id}`} name={names[id]}>
        <PieceEditor
          version={version}
          name={names[id]}
          piece={version.pieces[id]}
          onChange={(piece) => onChange({ ...version.pieces, [id]: piece })}
        />
      </LookPartCaption>
      <div
        className="mt-1 overflow-hidden rounded-lg border border-border p-6"
        style={{ background: colorValue(version, 'page') }}
      >
        {children}
      </div>
    </figure>
  )
  return (
    <section aria-label={t('browser.savedLook.pieces', 'Pieces')} className="flex flex-col gap-4">
      {stage(
        'card',
        <div style={pieceStyle(version, card)}>
          <p
            style={{ ...textStyle(version, 'heading', card.text), margin: 0 }}
            className="break-words"
          >
            {t('browser.savedLook.cardTitle', 'Morning run')}
          </p>
          <p style={{ ...textStyle(version, 'body', card.text), margin: '8px 0 0' }}>
            {t('browser.savedLook.cardBody', 'Three laps round the park, then coffee.')}
          </p>
          <p style={{ ...textStyle(version, 'small', quiet), margin: '8px 0 0' }}>
            {t('browser.savedLook.cardNote', 'Saturday at 8')}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2" style={{ background: cardFill }}>
            <span style={{ ...pieceStyle(version, button), ...inline }}>
              {t('browser.savedLook.join', 'Join in')}
            </span>
            <span style={{ ...pieceStyle(version, quietButton), ...inline }}>
              {t('browser.savedLook.later', 'Maybe later')}
            </span>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        {stage(
          'button',
          <div className="flex justify-center">
            <span style={{ ...pieceStyle(version, button), ...inline }}>
              {t('browser.savedLook.save', 'Save')}
            </span>
          </div>
        )}
        {stage(
          'quietButton',
          <div className="flex justify-center">
            <span style={{ ...pieceStyle(version, quietButton), ...inline }}>
              {t('browser.savedLook.cancel', 'Cancel')}
            </span>
          </div>
        )}
      </div>
      {stage(
        'field',
        <div>
          <p style={{ ...textStyle(version, 'label', 'text'), margin: '0 0 6px' }}>
            {t('browser.savedLook.fieldLabel', 'Your name')}
          </p>
          <div style={pieceStyle(version, field)}>
            {t('browser.savedLook.fieldValue', 'Sam Rivers')}
          </div>
        </div>
      )}
    </section>
  )
}

const NONE = 'none'

function PieceEditor({
  version,
  name,
  piece,
  onChange
}: {
  version: LookVersion
  name: string
  piece: LookPiece
  onChange: (piece: LookPiece) => void
}): React.JSX.Element {
  const t = useTranslate()
  const none = t('browser.savedLook.none', 'None')
  const colors = version.colors.map(({ id, name: label, value }) => ({ id, label, value }))
  const sizes = (list: LookVersion['spacing']): { id: string; label: string }[] =>
    list.map(({ id, value }) => ({ id, label: `${value}px` }))
  return (
    <Popover>
      <span className={QUIET}>
        <PopoverTrigger asChild>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('browser.savedLook.changePiece', 'Change {{name}}', { name })}
          >
            <SlidersHorizontal />
          </Button>
        </PopoverTrigger>
      </span>
      <PopoverContent align="end" className="w-64">
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 p-3 text-xs">
          <TokenChoice
            label={t('browser.savedLook.fill', 'Fill')}
            value={piece.fill}
            options={colors}
            none={none}
            onChange={(fill) => onChange({ ...piece, fill })}
          />
          <TokenChoice
            label={t('browser.savedLook.words', 'Text')}
            value={piece.text}
            options={colors}
            onChange={(text) => onChange({ ...piece, text: text ?? piece.text })}
          />
          <TokenChoice
            label={t('browser.savedLook.line', 'Line')}
            value={piece.borderWidth > 0 ? piece.border : null}
            options={colors}
            none={none}
            onChange={(border) =>
              onChange({
                ...piece,
                border,
                borderWidth: border ? Math.max(1, piece.borderWidth) : 0
              })
            }
          />
          <TokenChoice
            label={t('browser.savedLook.corner', 'Corner')}
            value={piece.corner}
            options={sizes(version.corners)}
            none={none}
            onChange={(corner) => onChange({ ...piece, corner })}
          />
          <TokenChoice
            label={t('browser.savedLook.shadow', 'Shadow')}
            value={piece.shadow}
            options={version.shadows.map(({ id, name: label }) => ({ id, label }))}
            none={none}
            onChange={(shadow) => onChange({ ...piece, shadow })}
          />
          <TokenChoice
            label={t('browser.savedLook.sides', 'Side space')}
            value={piece.padX}
            options={sizes(version.spacing)}
            onChange={(padX) => onChange({ ...piece, padX: padX ?? piece.padX })}
          />
          <TokenChoice
            label={t('browser.savedLook.ends', 'Top space')}
            value={piece.padY}
            options={sizes(version.spacing)}
            onChange={(padY) => onChange({ ...piece, padY: padY ?? piece.padY })}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function TokenChoice({
  label,
  value,
  options,
  none,
  onChange
}: {
  label: string
  value: string | null
  options: readonly { id: string; label: string; value?: string }[]
  /** Set where the piece may go without this token. */
  none?: string
  onChange: (id: string | null) => void
}): React.JSX.Element {
  return (
    <>
      <span aria-hidden="true">{label}</span>
      <Select value={value ?? NONE} onValueChange={(next) => onChange(next === NONE ? null : next)}>
        <SelectTrigger size="xs" aria-label={label} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {none ? <SelectItem value={NONE}>{none}</SelectItem> : null}
          {options.map((option) => (
            <SelectItem key={option.id} value={option.id}>
              {option.value ? (
                <span
                  aria-hidden="true"
                  className="size-3 rounded-xs border border-border"
                  style={{ background: option.value }}
                />
              ) : null}
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )
}
