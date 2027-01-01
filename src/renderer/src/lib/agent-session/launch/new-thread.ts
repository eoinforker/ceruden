// The + button's new thread: the default agent, straight away, in the project's open workspace or in no project.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureAgentTabLaunchContext } from '@/lib/agent-session/launch/pane/agent-tab-launch-context'
import { resolveDefaultAgentForWorktreeNewTab } from '@/lib/agent-session/launch/shortcuts/agent-tab-shortcuts'
import { readNewAgentTabDefault } from '@/components/terminal/keyboard-shortcuts/terminal-agent-tab-shortcut'
import { activateAndRevealWorktreeWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { reportAgentWorkspaceActivation } from '@/lib/workspace/activation/worktree-activation-outcome'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { projectWorkspaceId, starterWorkspaceId } from './thread-place'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { LaunchSource } from '../../../../../shared/telemetry/schemas/telemetry-property-schemas'

function openAccountsSettings(): void {
  appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
  appStoreActions.openSettingsPage()
}

async function findThreadWorkspace(repo: Repo | undefined): Promise<string | null> {
  const state = useAppStore.getState()
  if (!repo && state.activeWorktreeId && selectKnownWorktreeById(state, state.activeWorktreeId)) {
    return state.activeWorktreeId
  }
  const project = repo ?? state.repos.find((entry) => entry.id === state.activeRepoId)
  return project ? projectWorkspaceId(project) : starterWorkspaceId()
}

let starting = false

/** Starts a thread in `repo`, or where the window already is. A second press while one opens does nothing. */
export async function startNewThread(args: {
  repo?: Repo
  launchSource: LaunchSource
}): Promise<void> {
  if (starting) {
    return
  }
  starting = true
  try {
    await openThread(args)
  } catch (error) {
    console.error('Could not start a new thread', error)
    toast.error(translate('newThread.failed', 'Could not start a new thread. Try again.'))
  } finally {
    starting = false
  }
}

async function openThread(args: { repo?: Repo; launchSource: LaunchSource }): Promise<void> {
  const worktreeId = await findThreadWorkspace(args.repo)
  if (!worktreeId) {
    toast.error(
      translate('newThread.noWorkspace', 'This project is not open yet. Try again in a moment.')
    )
    return
  }
  const context = captureAgentTabLaunchContext(worktreeId)
  const agent =
    readNewAgentTabDefault(useAppStore.getState(), worktreeId) ??
    (await resolveDefaultAgentForWorktreeNewTab(useAppStore.getState, worktreeId).catch(() => null))
  if (!agent) {
    context.focusIntent.cancel()
    openAccountsSettings()
    toast.message(
      translate(
        'auto.components.Terminal.5b2c1a9e44',
        'No agent CLI detected. Install one or pick a default agent in Settings.'
      ),
      {
        action: {
          label: translate('newThread.openAccounts', 'Open Accounts'),
          onClick: openAccountsSettings
        }
      }
    )
    return
  }
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    ...context,
    agent,
    worktreeId,
    // A thread is a chat wherever the agent has one, whatever new tabs open as.
    preferredSurface: 'chat',
    launchSource: args.launchSource,
    beforeSurfaceOpen: () =>
      reportAgentWorkspaceActivation(
        activateAndRevealWorktreeWithOutcome(worktreeId, {
          agent,
          providesInitialSurface: true,
          sidebarRevealBehavior: 'auto'
        }),
        agent
      )
  })
  if (outcome && !('refused' in outcome) && outcome.surface.kind === 'local-terminal') {
    focusTerminalTabSurface(outcome.surface.tabId)
  }
}
