import React from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { useBotForWorkspace } from '@/components/bots/bot-workspace'
import { CrewFace } from '@/components/sidebar/workspace-card/crew/CrewFace'
import type { CrewMood } from '@/components/sidebar/workspace-card/crew/crew-voice'
import { useTranslate } from '@/i18n/use-translate'
import {
  agentListStatusNeedsYou,
  type AgentListStatus
} from '../../../../../shared/agent-status/presentation/agent-list-status'
import {
  activityThreadStatusId,
  threadAgentStateLabel
} from '../threads/activity-thread-presentation'
import type { AgentPaneThread } from '../threads/activity-thread-types'

function threadMood(status: AgentListStatus): CrewMood {
  if (agentListStatusNeedsYou(status)) {
    return 'needs'
  }
  if (status === 'failed') {
    return 'failed'
  }
  return status === 'working' || status === 'monitoring' ? 'working' : 'idle'
}

/** The workspace's face, the same one its card wears, with this thread's state. */
export function ThreadFace({ thread }: { thread: AgentPaneThread }): React.JSX.Element {
  const t = useTranslate()
  const label = threadAgentStateLabel(thread, t)
  const bot = useBotForWorkspace(thread.worktree.id, thread.worktree.hostId)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="mt-0.5 inline-flex shrink-0">
          <CrewFace
            worktree={thread.worktree}
            project={thread.repo}
            picture={bot ? <BotAvatar bot={bot} className="size-8 rounded-lg" /> : undefined}
            mood={threadMood(activityThreadStatusId(thread))}
          />
          <span className="sr-only">{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
