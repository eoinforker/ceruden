import type React from 'react'
import { cn } from '@/lib/class-names'
import { DEFAULT_REPO_BADGE_COLOR } from '../../../../../../shared/repository/appearance/repo-badge-color'
import { WORKSPACE_GLYPHS, type WorkspaceGlyphId } from './workspace-glyph-art'

/** The app icon's stacked layers, outermost first: [stroke width, lightness]. */
const LAYERS = [
  [25, 0.5],
  [18.5, 0.6],
  [12.5, 0.71]
] as const

// Neighbors in one project shift hue a little, so they read as a family and not as copies.
const HUE_SHIFTS = [0, 24, -24] as const
const GLYPH_IDS = Object.keys(WORKSPACE_GLYPHS)

/** A workspace's own mark in its project's color. Faces are for bots, folders for projects. */
export function WorkspaceMark({
  id,
  color,
  className
}: {
  id: WorkspaceGlyphId
  color: string | null
  className?: string
}): React.JSX.Element {
  const [line, second] = WORKSPACE_GLYPHS[id]
  const hue = `calc(h + ${HUE_SHIFTS[GLYPH_IDS.indexOf(id) % HUE_SHIFTS.length]})`
  const shade = (lightness: number, chroma: number): string =>
    `oklch(from ${color ?? DEFAULT_REPO_BADGE_COLOR} ${lightness} min(c, ${chroma}) ${hue})`
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden
      className={cn('block shrink-0', className)}
      style={{ background: shade(0.42, 0.12) }}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {LAYERS.map(([width, lightness]) => (
        <path
          key={width}
          d={line + second}
          strokeWidth={width}
          style={{ stroke: shade(lightness, 0.15) }}
        />
      ))}
      <path d={second} strokeWidth="4" style={{ stroke: shade(0.9, 0.07) }} />
      <path d={line} strokeWidth="4.2" style={{ stroke: 'oklch(0.98 0.02 85)' }} />
    </svg>
  )
}
