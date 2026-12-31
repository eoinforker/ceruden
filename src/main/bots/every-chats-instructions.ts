// What every chat on this host is told after its bot's own instructions.
import type { Bot } from '../../shared/bot-types'
import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { withCommandQueueInstructions } from '../command-queue/command-queue-instructions'
import type { ProjectMemoryCatalog } from '../project-memory/project-memory-place'
import { withProjectMemoryInstructions } from '../project-memory/project-memory-service'
import type { BotProjectRuntimeEnvStore } from './bot-project-runtime-env'
import { appendBotBoundProjectInstructions } from './bot-project-session-context'

export type EveryChatsSettings = Pick<GlobalSettings, 'nativeChatQueueHeavyCommands'>

export async function withEveryChatsInstructions(
  base: string | null,
  bot: (Pick<Bot, 'projectId'> & Partial<Pick<Bot, 'useHelpers'>>) | null,
  record: Pick<AgentSessionRecord, 'location'>,
  store: ProjectMemoryCatalog &
    BotProjectRuntimeEnvStore & { getSettings?: () => EveryChatsSettings }
): Promise<string | null> {
  const own = await appendBotBoundProjectInstructions(base, bot, store)
  const queued = withCommandQueueInstructions(own, record, store.getSettings?.())
  return withProjectMemoryInstructions(queued, record, store)
}
