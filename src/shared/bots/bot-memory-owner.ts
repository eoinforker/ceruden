// Who owns a bot's durable memory: Ceruden (MEMORY.md + memory upkeep) or the agent itself.
// Absent or malformed values default to 'ceruden' for backwards compatibility.
import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import type { Bot } from './bot-record-schemas'

export const BOT_MEMORY_OWNERS = ['ceruden', 'agent'] as const
export type BotMemoryOwner = (typeof BOT_MEMORY_OWNERS)[number]

export const DEFAULT_BOT_MEMORY_OWNER: BotMemoryOwner = 'ceruden'

export const BotMemoryOwnerSchema = lazyZodSchema(() => z.enum(BOT_MEMORY_OWNERS))

/** Topic file where quarantined background-run memory proposals are staged for review. */
export const BOT_MEMORY_PROPOSED_TOPIC = 'proposed'
export const BOT_MEMORY_PROPOSED_FILE = `${BOT_MEMORY_PROPOSED_TOPIC}.md`

export function botMemoryOwner(
  bot: Partial<Pick<Bot, 'memoryOwner'>> | null | undefined
): BotMemoryOwner {
  return bot?.memoryOwner === 'agent' ? 'agent' : DEFAULT_BOT_MEMORY_OWNER
}

export function isCerudenManagedMemory(
  bot: Partial<Pick<Bot, 'memoryOwner'>> | null | undefined
): boolean {
  return botMemoryOwner(bot) === 'ceruden'
}
