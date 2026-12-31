import type React from 'react'
import type { DesignBox, DesignLayout } from '../../../../../shared/studio/design/design-layouts'
import type { DesignPalette } from '../../../../../shared/studio/design/design-recipe'

const PAGE = { width: 36, height: 48, margin: 2.5 }

function rect({ box, bleed }: DesignBox): { x: number; y: number; width: number; height: number } {
  const at = (value: number, size: number): number =>
    bleed && (value === 0 || value === 12)
      ? (value / 12) * size
      : PAGE.margin + (value / 12) * (size - 2 * PAGE.margin)
  const [x, y] = [at(box[0], PAGE.width), at(box[1], PAGE.height)]
  return { x, y, width: at(box[2], PAGE.width) - x, height: at(box[3], PAGE.height) - y }
}

/** A layout as blocks in the current colors: quicker to read, and to draw, than a small poster. */
export function DesignLayoutThumb({
  layout,
  palette
}: {
  layout: DesignLayout
  palette: DesignPalette
}): React.JSX.Element {
  const headline = rect(layout.headline)
  const bars = (layout.headline.repeat ?? 1) * 2
  const vertical = layout.headline.vertical
  const step = vertical ? headline.width / 2 : Math.min(6, headline.height / bars)
  const top =
    layout.headline.valign === 'end' ? headline.y + headline.height - step * bars : headline.y
  const block = (part: DesignBox & { round?: boolean }, fill: string, opacity: number) => {
    const area = rect(part)
    return part.round ? (
      <circle
        cx={area.x + area.width / 2}
        cy={area.y + area.height / 2}
        r={Math.min(area.width, area.height) / 2}
        fill={fill}
        opacity={opacity}
      />
    ) : (
      <rect {...area} fill={fill} opacity={opacity} />
    )
  }
  return (
    <svg viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} className="block w-full" aria-hidden>
      <rect width={PAGE.width} height={PAGE.height} fill={palette.paper} />
      {layout.panel ? block(layout.panel, palette.accent, 1) : null}
      {layout.picture ? block(layout.picture, palette.accent, 0.75) : null}
      {Array.from({ length: bars }, (_, index) => (
        <rect
          key={index}
          x={vertical ? headline.x + index * step : headline.x}
          y={vertical ? headline.y : top + index * step}
          width={vertical ? step * 0.7 : headline.width * (index % 2 === 0 ? 0.6 : 0.92)}
          height={vertical ? headline.height * (index % 2 === 0 ? 0.92 : 0.6) : step * 0.7}
          fill={layout.headline.onPanel ? palette.paper : palette.ink}
        />
      ))}
    </svg>
  )
}
