import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import type { AgentType } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { useBotChatPersona } from '../../bots/bot-chat-persona'
import { NativeChatEmptyState } from './NativeChatEmptyState'
import { NativeChatInstallHero } from './NativeChatInstallHero'
import type { NativeChatInstallSlotState } from './NativeChatInstallSlot'
import type { BotChatHome } from '../../bots/bot-workspace'
import { useWorkspaceChatPersona } from './use-workspace-chat-persona'

export function NativeChatEmptyPane(props: {
  slot: NativeChatInstallSlotState
  agent: AgentType
  home: BotChatHome | null
}): React.JSX.Element {
  const { slot, agent, home } = props
  const botPersona = useBotChatPersona(home)
  const workspacePersona = useWorkspaceChatPersona(home, agent)
  return slot.kind === 'install' ? (
    <NativeChatInstallHero slot={slot} agentLabel={structuredAgentLabel(agent)} />
  ) : (
    <NativeChatEmptyState kind="empty" agent={agent} persona={botPersona ?? workspacePersona} />
  )
}
