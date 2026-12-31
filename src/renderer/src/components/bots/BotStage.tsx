import { parseBotAvatar, type BotMascotId } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import {
  DEFAULT_BOT_AVATAR_COLOR,
  isDarkBotAvatarColor
} from '../../../../shared/bots/bot-avatar-color'
import {
  BOT_PATTERN_BOT_WIDTH,
  BOT_PATTERN_SIZE,
  BOT_PATTERN_VIEW_BOX,
  botPatternForMascot
} from '../../../../shared/bots/bot-pattern'
import { cn } from '@/lib/class-names'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { BotMascotBitmapTile } from './BotMascotBitmapTile'
import { DRAWN_STAGE_STYLE, markTileBackground } from './mark-tile-colors'

/** A bot in its own colour and pattern, standing at the bottom edge. Its colour is the same in every theme. */
export function BotStage({
  id,
  color,
  botPx,
  className,
  children
}: {
  id: BotMascotId
  color: string | null | undefined
  /** How wide the bot is drawn; the pattern spreads from it at the same scale. */
  botPx: number
  className?: string
  /** The bot, when it is a control; it must be `botPx` wide with a transparent tile. */
  children?: React.ReactNode
}): React.JSX.Element {
  const fill = color ?? DEFAULT_BOT_AVATAR_COLOR
  const drawn =
    useAppStoreKey('settings', (settings) => settings?.faceStyle ?? 'animals') !== 'animals'
  const pattern = botPatternForMascot(id)
  const size = (botPx / BOT_PATTERN_BOT_WIDTH) * BOT_PATTERN_SIZE
  return (
    <div
      style={{
        backgroundColor: fill,
        color: `color-mix(in oklab, ${fill} 90%, ${isDarkBotAvatarColor(fill) ? 'white' : 'black'})`,
        forcedColorAdjust: 'none',
        ...(drawn ? { ...DRAWN_STAGE_STYLE, backgroundImage: markTileBackground(fill) } : null)
      }}
      className={cn(
        'relative flex shrink-0 items-end justify-center overflow-hidden pt-3',
        className
      )}
    >
      <svg
        aria-hidden
        width={size}
        height={size}
        viewBox={BOT_PATTERN_VIEW_BOX}
        className="pointer-events-none absolute bottom-0 left-1/2 max-w-none -translate-x-1/2"
      >
        {pattern.fill ? <path d={pattern.fill} fill="currentColor" /> : null}
        {pattern.stroke ? (
          <path
            d={pattern.stroke.d}
            fill="none"
            stroke="currentColor"
            strokeWidth={pattern.stroke.width}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
      </svg>
      {children ?? (
        <BotMascotBitmapTile
          id={id}
          color={fill}
          className="bg-transparent!"
          style={{ width: botPx, height: botPx }}
        />
      )}
    </div>
  )
}

type StagedBot = Pick<Bot, 'avatar' | 'avatarColor'>

/** The creature a bot can stand on its stage as; null for an uploaded picture, an emoji or an initial. */
export function botStageMascot(bot: StagedBot): BotMascotId | null {
  const avatar = parseBotAvatar(bot.avatar)
  return avatar?.kind === 'mascot' ? avatar.id : null
}

/** A bot's own stage, or nothing when its picture isn't one of the creatures. */
export function OwnBotStage({
  bot,
  ...stage
}: { bot: StagedBot } & Omit<
  React.ComponentProps<typeof BotStage>,
  'id' | 'color'
>): React.JSX.Element | null {
  const id = botStageMascot(bot)
  return id ? <BotStage id={id} color={bot.avatarColor} {...stage} /> : null
}
