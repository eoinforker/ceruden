import type { AgentSessionRecord } from '../../shared/agent-session/lifecycle/agent-session-record'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'

const INSTRUCTIONS = [
  '## Heavy commands',
  'Several agents share this computer, so run full test suites, builds and installs through its queue: `ceru queue -- <command>`. It waits its turn, then runs the command in place with its own output and exit code. Run quick commands directly.',
  'Waiting counts against your tool’s time limit: raise it, or run the command in the background.'
].join('\n')

/** The queue runs commands on this computer, so chats over SSH or in WSL are not told of it. */
export function withCommandQueueInstructions(
  own: string | null,
  { location }: Pick<AgentSessionRecord, 'location'>,
  settings: Pick<GlobalSettings, 'nativeChatQueueHeavyCommands'> | undefined
): string | null {
  return settings?.nativeChatQueueHeavyCommands === true &&
    location.executionHostId === LOCAL_EXECUTION_HOST_ID &&
    location.wslDistro === null
    ? [own, INSTRUCTIONS].filter(Boolean).join('\n\n')
    : own
}
