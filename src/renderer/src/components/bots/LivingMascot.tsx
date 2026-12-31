import type { BotMascotId } from '../../../../shared/bot-avatar'
import { cn } from '@/lib/class-names'
import { BOT_MASCOT_URLS } from './bot-mascots'

type Lids = {
  /** Top left of each open eye on the 512 px art. */
  at: readonly (readonly [x: number, y: number])[]
  size: readonly [width: number, height: number]
  fur: string
}

const ART_PX = 512
const INK = 'rgb(17 36 72)'
const LIDS: Partial<Record<BotMascotId, Lids>> = {
  F1: {
    at: [
      [134, 269],
      [293, 308]
    ],
    size: [68, 76],
    fur: 'rgb(43 133 196)'
  },
  I1: {
    at: [
      [116, 235],
      [300, 280]
    ],
    size: [75, 84],
    fur: 'rgb(252 246 228)'
  },
  // Its other eye is behind the magnifying glass, so it winks.
  K2: { at: [[132, 274]], size: [68, 75], fur: 'rgb(255 255 255)' },
  R3: {
    at: [
      [93, 142],
      [353, 182]
    ],
    size: [103, 105],
    fur: 'rgb(120 182 137)'
  },
  T1: {
    at: [
      [134, 232],
      [293, 257]
    ],
    size: [66, 72],
    fur: 'rgb(215 105 67)'
  }
}

function share(px: number): string {
  return `${(px / ART_PX) * 100}%`
}

/** A mascot that blinks and tips its head. A parent may set `--look-x`, from -1 to 1. */
export function LivingMascot({
  id,
  blinkDelay = '0s',
  className
}: {
  id: BotMascotId
  blinkDelay?: string
  className?: string
}): React.JSX.Element {
  const lids = LIDS[id]
  return (
    <span className={cn('living-mascot relative block', className)}>
      <img src={BOT_MASCOT_URLS[id]} alt="" draggable={false} className="size-full" />
      {lids?.at.map(([x, y]) => (
        <span
          key={x}
          className="living-mascot-lid"
          style={{
            left: share(x),
            top: share(y),
            width: share(lids.size[0]),
            height: share(lids.size[1]),
            background: `linear-gradient(${lids.fur} 86%, ${INK} 86%)`,
            animationDelay: blinkDelay
          }}
        />
      ))}
    </span>
  )
}
