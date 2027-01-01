import { toast } from 'sonner'
import { botErrorMessage } from '@/components/bots/bot-presentation'
import { translate } from '@/i18n/i18n'
import { createBot } from '@/lib/bot-catalog'
import { readHostBots } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { isBotAgent, type Bot } from '../../../../shared/bot-types'
import { proposalCreateParams, templateProposal } from '../../../../shared/bots/bot-proposal'
import type { BotTemplate } from '../../../../shared/bots/bot-templates'
import { botTemplateBotName } from '../../../../shared/bots/bot-template-text'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../shared/repository/repo-types'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { launchOnboardingCompletionAgent } from './onboarding-completion-agent-launch'
import { resolveOnboardingStarterWorkspaceId } from './onboarding-workspace-selection'

/** Makes the picked bot, already working on `task`; null, with a toast, when it could not be made. */
export async function createOnboardingBot(
  template: BotTemplate,
  agent: TuiAgent,
  project: Repo,
  task: string,
  useHostMcpServers: boolean
): Promise<Bot | null> {
  if (!isBotAgent(agent)) {
    return null
  }
  const name = botTemplateBotName(
    template,
    readHostBots(LOCAL_EXECUTION_HOST_ID).map((bot) => bot.name),
    translate
  )
  const state = useAppStore.getState()
  const projectId =
    state.projectHostSetups.find((setup) => setup.repoId === project.id)?.projectId ??
    state.projects.find((entry) => entry.sourceRepoIds.includes(project.id))?.id
  try {
    return await createBot(LOCAL_EXECUTION_HOST_ID, {
      ...proposalCreateParams(templateProposal(template, { name }), agent, {
        templatePackages: true,
        templateNameShown: name
      }),
      avatarColor: template.color,
      ...(projectId ? { projectId } : {}),
      ...(useHostMcpServers ? { useHostMcpServers: true as const } : {}),
      firstMessage: task
    })
  } catch (error) {
    toast.error(botErrorMessage(error))
    return null
  }
}

/** The ready-made bots work on code that exists, and live on this computer beside it. */
export function onboardingBotsCanUse(project: Repo | null): project is Repo {
  return project !== null && getRepoExecutionHostId(project) === LOCAL_EXECUTION_HOST_ID
}

/** Opens `agent` on `task` in the project's own checkout, or in the starter folder without one. */
export async function startOnboardingAgent(
  agent: TuiAgent,
  project: Repo | null,
  task?: string
): Promise<void> {
  let host: ExecutionHostId | undefined = project ? getRepoExecutionHostId(project) : undefined
  let worktreeId: string | null = null
  if (project) {
    await appStoreActions.fetchWorktrees(project.id, host ? { executionHostId: host } : undefined)
    const state = useAppStore.getState()
    const worktrees = (selectWorktreesByRepo(state)[project.id] ?? []).filter(
      (worktree) => !worktree.hostId || worktree.hostId === host
    )
    worktreeId = (worktrees.find((worktree) => worktree.isMainWorktree) ?? worktrees[0])?.id ?? null
  } else {
    worktreeId = await resolveOnboardingStarterWorkspaceId(useAppStore.getState)
    if (worktreeId) {
      const worktree = selectKnownWorktreeById(useAppStore.getState(), worktreeId)
      host = worktree?.hostId ?? LOCAL_EXECUTION_HOST_ID
    }
  }
  if (!worktreeId) {
    toast.error(
      translate(
        'components.onboarding.start.noWorkspace',
        'Could not open a starter workspace. Add a folder or try starting a new chat.'
      )
    )
    return
  }
  await launchOnboardingCompletionAgent(worktreeId, agent, host, task)
}
