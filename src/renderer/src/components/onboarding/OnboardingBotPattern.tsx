import {
  BOT_PATTERN_SIZE,
  BOT_PATTERN_VIEW_BOX,
  botPattern
} from '../../../../shared/bots/bot-pattern'

/** The bot's work, drawn large behind it. Fixed size, so it lines up with the bot in any window. */
export function OnboardingBotPattern({
  templateId
}: {
  templateId: string
}): React.JSX.Element | null {
  const pattern = botPattern(templateId)
  return pattern ? (
    <svg
      aria-hidden
      width={BOT_PATTERN_SIZE}
      height={BOT_PATTERN_SIZE}
      viewBox={BOT_PATTERN_VIEW_BOX}
      className="absolute bottom-0 left-1/2 max-w-none -translate-x-1/2"
      style={{ color: pattern.color }}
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
  ) : null
}
