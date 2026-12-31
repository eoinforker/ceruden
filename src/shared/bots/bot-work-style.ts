// How a bot works, as its owner set it: whether it hands code work to worker agents, and whether it
// keeps Items and question cards. Both are on unless turned off, so older records read as on.
import type { Bot } from './bot-record-schemas'

export type BotWorkStyle = { useHelpers: boolean; trackItems: boolean }

export const DEFAULT_BOT_WORK_STYLE: BotWorkStyle = { useHelpers: true, trackItems: true }

export function botWorkStyle(
  bot: Partial<Pick<Bot, 'useHelpers' | 'trackItems'>> | null | undefined
): BotWorkStyle {
  return { useHelpers: bot?.useHelpers !== false, trackItems: bot?.trackItems !== false }
}
