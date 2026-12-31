import type React from 'react'

export const CREAM = '#fdf4e3'

/** On a stage the face shares the stage's own shade, so its tile goes clear. */
export const DRAWN_STAGE_STYLE: React.CSSProperties & Record<'--face-tile', string> = {
  color: `color-mix(in oklab, ${CREAM} 9%, transparent)`,
  '--face-tile': 'none'
}

/** The deep shade of a bot's tile that marks and shapes are drawn on. */
export function markTileBackground(tile: string): string {
  return `linear-gradient(165deg, oklch(from ${tile} 0.36 calc(c * 1.05) h), oklch(from ${tile} 0.6 calc(c * 1.5) h))`
}
