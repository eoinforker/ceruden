import type React from 'react'
import { Check, CornerDownRight } from 'lucide-react'
import { DressedBotMascotTile } from '../../bots/BotMascotBitmapTile'
import type { PreviewVariantId } from './studio-preview-palette'

/**
 * Compact 5-panelist Critique Theater summary + clickable follow-up suggestions
 * (adapted from nexu-io/open-design Studio & Critique Theater pattern, Apache-2.0).
 */
export function CritiqueScoreStrip({ variant }: { variant: PreviewVariantId }): React.JSX.Element {
  const isDark = variant === 'baseline-dark' || variant === 'hazel' || variant === 'north'
  const isHazel = variant === 'hazel'
  const isNorth = variant === 'north'
  const pillBg = isHazel ? 'rgb(11 74 112 / 0.85)' : isNorth ? 'rgb(21 64 77 / 0.85)' : '#0a6496'
  const pillFg = isHazel ? '#67c6ff' : isNorth ? '#c8f0fc' : '#f6f9fc'
  const cardBg = isHazel ? '#12181e' : isNorth ? '#101d22' : isDark ? '#12181c' : '#faf8f3'
  const border = isHazel
    ? 'rgb(167 206 232 / 0.12)'
    : isNorth
      ? 'rgb(153 218 238 / 0.14)'
      : isDark
        ? 'rgb(255 255 255 / 0.09)'
        : 'rgb(38 32 20 / 0.09)'

  return (
    <div className="flex flex-col gap-1.5 px-3 pb-2">
      <div
        className="flex flex-col gap-1.5 rounded-xl border px-2.5 py-2"
        style={{ backgroundColor: cardBg, borderColor: border }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <DressedBotMascotTile
              id="A1"
              color="#c5dfb5"
              outfit="artist"
              className="size-4.5 shrink-0 rounded-[5px]"
            />
            <span className="truncate text-2xs font-semibold text-foreground">
              Design Critic · Round 2
            </span>
          </div>
          <span
            className="inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-3xs font-semibold tabular-nums"
            style={{ backgroundColor: pillBg, color: pillFg }}
          >
            <Check className="size-2.5" />
            9.3 / 10
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-3xs text-muted-foreground tabular-nums">
          {['Critic 9.1', 'Brand 9.0', 'A11y 10', 'Copy 9.2'].map((lane) => (
            <span
              key={lane}
              className="rounded-md border px-1.5 py-0.5"
              style={{
                borderColor: border,
                backgroundColor: isDark ? 'rgb(255 255 255 / 0.03)' : 'rgb(255 255 255 / 0.8)'
              }}
            >
              {lane}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1">
        {['Apply note #2 and compare 390px mobile', 'Tighten card padding from 24px to 20px'].map(
          (prompt) => (
            <div
              key={prompt}
              className="flex items-center gap-1.5 rounded-lg border px-2 py-1 text-2xs text-foreground/85"
              style={{ backgroundColor: cardBg, borderColor: border }}
            >
              <CornerDownRight className="size-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{prompt}</span>
            </div>
          )
        )}
      </div>
    </div>
  )
}
