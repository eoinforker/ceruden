import { Bot as BotIcon, GitBranchPlus } from 'lucide-react'
import { useBotForWorkspace } from '@/components/bots/bot-workspace'
import { AgentSessionContinuationMenuItem } from '@/components/agent-session-continuation/AgentSessionContinuationMenuItem'
import { canForkWorkspace } from '@/components/terminal-pane/session-fork/terminal-agent-session-fork'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useBotsEnabled } from '@/lib/bot-catalog'
import type { NativeChatHandOffDestination } from './use-native-chat-hand-off'

/** Where this thread can go next. A bot's own chat offers only another agent. */
export function ContinueThreadMenuItems({
  pane,
  disabled,
  onSelect
}: {
  pane: { worktreeId: string } | undefined
  disabled?: boolean
  onSelect: (destination: NativeChatHandOffDestination) => void
}): React.JSX.Element {
  const t = useTranslate()
  const worktreeId = pane?.worktreeId ?? null
  const onBotPage = useBotForWorkspace(worktreeId) !== null
  const botsEnabled = useBotsEnabled()
  return (
    <>
      {!onBotPage && worktreeId && canForkWorkspace(worktreeId) ? (
        <DropdownMenuItem disabled={disabled} onSelect={() => onSelect('workspace')}>
          <GitBranchPlus />
          {t('continueThread.ownWorkspace', 'Continue in its own workspace')}
        </DropdownMenuItem>
      ) : null}
      {!onBotPage && botsEnabled ? (
        <DropdownMenuItem disabled={disabled} onSelect={() => onSelect('bot')}>
          <BotIcon />
          {t('continueThread.bot', 'Turn into a bot…')}
        </DropdownMenuItem>
      ) : null}
      <AgentSessionContinuationMenuItem disabled={disabled} onSelect={() => onSelect('agent')} />
    </>
  )
}
