import { useId } from 'react'
import type React from 'react'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { BOT_MARK_ART } from './bot-mark-art'
import { CREAM, markTileBackground } from './mark-tile-colors'

// Mask luminance, not visible colors.
const KEEP = 'white'
const CUT = 'black'

/** A mascot drawn the way the logo is: heavy cream strokes on a deep shade of its tile. */
export function BotMark({ id, tile }: { id: BotMascotId; tile: string }): React.JSX.Element {
  const maskId = useId()
  const art = BOT_MARK_ART[id]
  const cut = art.hat !== undefined || art.gap !== undefined
  return (
    <svg
      viewBox="-9 -8 82 82"
      className="absolute inset-0 size-full"
      style={{ background: `var(--face-tile, ${markTileBackground(tile)})` }}
    >
      {cut ? (
        <mask id={maskId} maskUnits="userSpaceOnUse" x="-9" y="-9" width="82" height="82">
          <path d="M-9-9h82v82h-82z" fill={KEEP} />
          <g stroke={CUT} strokeLinecap="round" strokeLinejoin="round">
            {art.hat ? <path d={art.hat} fill={CUT} strokeWidth="9" /> : null}
            {art.gap ? <path d={art.gap.d} fill="none" strokeWidth={art.gap.width} /> : null}
          </g>
        </mask>
      ) : null}
      <g fill="none" stroke={CREAM} strokeLinecap="round" strokeLinejoin="round">
        <path d={art.line} strokeWidth="7.5" mask={cut ? `url(#${maskId})` : undefined} />
        <path d={art.thin} strokeWidth="4" />
        <path d={art.band} strokeWidth="4.5" />
        <path d={art.patch} strokeWidth="8.5" />
        {art.rings?.map(([x, y, r]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} strokeWidth="3.6" />
        ))}
        <g fill={CREAM}>
          <path d={art.fill} strokeWidth="2.8" />
          <path d={art.hat} strokeWidth="2.8" />
          {art.dots?.map(([x, y, r = 3.2]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r={r} stroke="none" />
          ))}
        </g>
      </g>
    </svg>
  )
}
