import type React from 'react'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { BOT_SHAPE_ART } from './bot-shape-art'
import { CREAM, markTileBackground } from './mark-tile-colors'

/** The marks without the animals: forms built from the logo's parts, drawn the same way. */
export function BotShape({ id, tile }: { id: BotMascotId; tile: string }): React.JSX.Element {
  const { line, accent, nose } = BOT_SHAPE_ART[id]
  const accentInk = `oklch(from ${tile} 0.84 calc(c * 1.1) h)`
  return (
    <svg
      viewBox="-9 -9 82 82"
      className="absolute inset-0 size-full"
      style={{ background: `var(--face-tile, ${markTileBackground(tile)})` }}
      fill="none"
      strokeWidth="7.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        d={accent}
        strokeWidth={nose ? 2.8 : undefined}
        style={{ stroke: accentInk, fill: accent.endsWith('Z') ? accentInk : undefined }}
      />
      <path d={line} stroke={CREAM} />
    </svg>
  )
}
