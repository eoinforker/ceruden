// New bot, filled in from a thread. Once made, the thread carries on in a chat with it.
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { suggestedBotAgent, suggestedBotName } from '../../../../../shared/bots/hand-over-workspace'
import type { Bot } from '../../../../../shared/bot-types'
import { NewBotDialog } from '../NewBotDialog'
import { closeThreadToBot, type ThreadToBotRequest } from './thread-to-bot-open'

function projectOf(worktreeId: string): string | undefined {
  const state = useAppStore.getState()
  const repoId = state.getKnownWorktreeById(worktreeId)?.repoId
  return repoId
    ? (state.projectHostSetups.find((setup) => setup.repoId === repoId)?.projectId ??
        state.projects.find((project) => project.sourceRepoIds.includes(repoId))?.id)
    : undefined
}

function hostOf(worktreeId: string): ExecutionHostId {
  return getExecutionHostIdForWorktree(useAppStore.getState(), worktreeId)
}

export function ThreadToBotFlow({ thread }: { thread: ThreadToBotRequest }): React.JSX.Element {
  const t = useTranslate()
  const agent = suggestedBotAgent([thread.agent])
  const title = thread.title ?? ''
  const carryOn = async (bot: Bot): Promise<void> => {
    const worktreeId = folderWorkspaceKey(bot.folderWorkspaceId)
    if (
      bot.agent === thread.agent &&
      bot.hostId === hostOf(thread.worktreeId) &&
      (await thread.openChat?.(worktreeId))
    ) {
      return
    }
    launchAgentInNewTabWithOutcome({
      requestId: createNonSecureContextUuid(),
      agent: bot.agent,
      worktreeId,
      workspaceExecutionHostId: bot.hostId,
      prompt: thread.prompt,
      promptDelivery: 'draft',
      preferredSurface: 'chat',
      launchSource: 'native_chat'
    })
  }
  return (
    <NewBotDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeThreadToBot()
        }
      }}
      initialName={suggestedBotName(title)}
      initialPurpose={title}
      initialSetup={agent ? { agent } : undefined}
      initialProjectId={projectOf(thread.worktreeId)}
      hosts={[...new Set<ExecutionHostId>([LOCAL_EXECUTION_HOST_ID, hostOf(thread.worktreeId)])]}
      origin={t(
        'bots.threadToBot.comesAlong',
        'From this thread. What was said so far comes along.'
      )}
      onCreated={(bot) => void carryOn(bot)}
    />
  )
}
