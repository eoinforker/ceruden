import { claudeRecord } from '../journal/claude-structured-item-translation'

const SELF_WAKING_TOOLS = new Set<unknown>(['CronCreate', 'ScheduleWakeup'])

/** The agent set a timer that only its running process holds, and that starts a turn later. */
export function claudeSetItselfATimer(message: Record<string, unknown>): boolean {
  if (message.type !== 'assistant') {
    return false
  }
  const content = claudeRecord(message.message)?.content
  return (
    Array.isArray(content) &&
    content.some((part) => SELF_WAKING_TOOLS.has(claudeRecord(part)?.name))
  )
}
