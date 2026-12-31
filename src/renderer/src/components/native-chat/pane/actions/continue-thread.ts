// Continue a thread somewhere of its own: a new git workspace, or a new bot.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { startAgentSessionFork } from '@/components/terminal-pane/session-fork/terminal-agent-session-fork'
import { openThreadToBot } from '@/components/bots/thread-to-bot/thread-to-bot-open'
import { resolveWorktreeDisplayName } from '@/lib/workspace/display/worktree-default-display-name'
import type { TuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent'

export type ThreadToContinue = {
  agent: TuiAgent
  worktreeId: string
  title?: string
  /** What was said so far, for whoever picks it up. */
  prompt: string
  openChat?: (worktreeId: string) => Promise<boolean>
  focusSource: () => void
}

export function continueThreadIn(destination: 'workspace' | 'bot', thread: ThreadToContinue): void {
  if (destination === 'bot') {
    openThreadToBot(thread)
    return
  }
  void continueInOwnWorkspace(thread)
}

async function continueInOwnWorkspace(thread: ThreadToContinue): Promise<void> {
  const source = useAppStore.getState().getKnownWorktreeById(thread.worktreeId)
  if (!(await startAgentSessionFork(thread)) || !source) {
    return
  }
  const changed = useAppStore.getState().gitStatusByWorktree[thread.worktreeId] ?? []
  toast.success(
    translate('continueThread.workspaceReady', 'This thread has its own workspace now.'),
    changed.length > 0
      ? {
          description: translate(
            'continueThread.uncommittedStay',
            'Changes you have not committed are still in {{name}}.',
            { name: resolveWorktreeDisplayName(source) }
          )
        }
      : undefined
  )
}
