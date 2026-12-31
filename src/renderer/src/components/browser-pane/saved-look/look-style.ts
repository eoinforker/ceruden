import type { CSSProperties } from 'react'
import {
  LOOK_PIECES,
  type LookColor,
  type LookPiece,
  type LookPieceId,
  type LookShadow,
  type LookTypeStyle,
  type LookVersion
} from '../../../../../shared/browser/saved-look/look-file'
import type { Translate } from '@/i18n/use-translate'

/** Shown while its part is hovered or focused, or while what it opened is open. */
export const QUIET =
  'flex opacity-0 group-hover/part:opacity-100 group-focus-within/part:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:opacity-100'

const byId = <T extends { id: string }>(items: readonly T[], id: string | null): T | undefined =>
  items.find((item) => item.id === id)

function withOpacity(hex: string, opacity: number): string {
  return `${hex}${Math.round(opacity * 255)
    .toString(16)
    .padStart(2, '0')}`
}

export const shadowStyle = (shadow: LookShadow | undefined): string | undefined =>
  shadow?.layers
    .map(
      ({ x, y, blur, spread, color, opacity }) =>
        `${x}px ${y}px ${blur}px ${spread}px ${withOpacity(color, opacity)}`
    )
    .join(', ')

/** Fonts are only named: one this computer lacks shows as the plain family behind it. */
export function typeStyle(type: LookTypeStyle | undefined): CSSProperties {
  if (!type) {
    return {}
  }
  const plain = type.family === 'System' ? 'system-ui' : `"${type.family}"`
  return {
    fontFamily: `${plain}, ${type.fallback === 'sans-serif' ? 'system-ui, sans-serif' : type.fallback}`,
    fontSize: type.size,
    fontWeight: type.weight,
    lineHeight: type.lineHeight,
    letterSpacing: `${type.spacing}em`
  }
}

export const colorValue = (version: LookVersion, id: string | null): string | undefined =>
  byId<LookColor>(version.colors, id)?.value

export function textStyle(version: LookVersion, typeId: string, colorId: string): CSSProperties {
  return {
    ...typeStyle(byId(version.type, typeId) ?? byId(version.type, 'body') ?? version.type[0]),
    color: colorValue(version, colorId) ?? colorValue(version, 'text')
  }
}

export function pieceStyle(version: LookVersion, piece: LookPiece): CSSProperties {
  const border = colorValue(version, piece.border)
  return {
    ...textStyle(version, piece.type, piece.text),
    background: colorValue(version, piece.fill) ?? 'transparent',
    border: border && piece.borderWidth > 0 ? `${piece.borderWidth}px solid ${border}` : 'none',
    borderRadius: byId(version.corners, piece.corner)?.value ?? 0,
    boxShadow: shadowStyle(byId(version.shadows, piece.shadow)),
    paddingInline: byId(version.spacing, piece.padX)?.value ?? 12,
    paddingBlock: byId(version.spacing, piece.padY)?.value ?? 8
  }
}

export function pieceNames(t: Translate): Record<LookPieceId, string> {
  return {
    button: t('browser.savedLook.button', 'Main button'),
    quietButton: t('browser.savedLook.quietButton', 'Second button'),
    field: t('browser.savedLook.field', 'Field'),
    card: t('browser.savedLook.card', 'Card')
  }
}

export { LOOK_PIECES }
