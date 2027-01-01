import { toast } from 'sonner'
import { revealFloatingWorkspacePanel } from '@/components/floating-terminal/workspace/floating-workspace-panel-reveal'
import type { Translate } from '@/i18n/use-translate'
import { persistAgentLaunchTabOrder } from '@/lib/agent-session/launch/pane/launch-agent-tab-order'
import { CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT } from '@/lib/terminal/output/terminal-command-finished-event'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { createWebRuntimeSessionTerminalOnHost } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-creation'
import { notifyWebRuntimeTerminalCreateFailure } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-create-failure-notice'
import { startStoppedWslHostForUserAct } from '@/runtime/hosts/wsl/wsl-host-user-start'
import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../shared/workspace/identity/floating-workspace-id'

/** Opens an in-app terminal running `installCommand` on `hostTarget`, or copies it when no workspace exists on a remote host. */
export async function launchAgentInstallTerminal({
  hostTarget,
  installCommand,
  t,
  autoRecheckOnFinish = false
}: {
  hostTarget: RuntimeClientTarget
  installCommand: string
  t: Translate
  autoRecheckOnFinish?: boolean
}): Promise<string | null> {
  const environmentId = hostTarget.kind === 'environment' ? hostTarget.environmentId : null
  try {
    const store = useAppStore.getState()
    if (environmentId) {
      if (!(await startStoppedWslHostForUserAct(environmentId))) {
        return null
      }
      const activeId = store.activeWorktreeId
      const activeMatches =
        activeId !== null &&
        runtimeEnvironmentIdOrLocalUnlessTwin(store, activeId) === environmentId
      const fallbackWorktreeId = activeMatches
        ? activeId
        : (Object.values(selectWorktreesByRepo(store))
            .flat()
            .find((wt) => runtimeEnvironmentIdOrLocalUnlessTwin(store, wt.id) === environmentId)
            ?.id ?? null)
      if (!fallbackWorktreeId) {
        await window.api.ui.writeClipboardText(installCommand)
        toast.info(
          t(
            'agentPicker.installCommandCopied',
            'Copied install command. Run it on this host, then click Check again.'
          )
        )
        return 'copied'
      }
      const outcome = await createWebRuntimeSessionTerminalOnHost(
        {
          worktreeId: fallbackWorktreeId,
          environmentId,
          command: installCommand,
          viewMode: 'terminal',
          activate: true
        },
        { notifyFailure: false }
      )
      if (outcome.status === 'failed') {
        notifyWebRuntimeTerminalCreateFailure(outcome.message, {
          environmentId,
          worktreeId: fallbackWorktreeId
        })
        return null
      }
      if (autoRecheckOnFinish) {
        watchInstallCommandFinish(fallbackWorktreeId, environmentId)
      }
      return fallbackWorktreeId
    }
    const worktreeId = store.activeWorktreeId ?? FLOATING_TERMINAL_WORKTREE_ID
    const tab = store.createTab(worktreeId, undefined, undefined, {
      pendingStartup: { command: installCommand },
      viewMode: 'terminal'
    })
    store.setActiveTabType('terminal', worktreeId)
    if (worktreeId === FLOATING_TERMINAL_WORKTREE_ID) {
      revealFloatingWorkspacePanel(store)
    } else {
      persistAgentLaunchTabOrder(worktreeId, tab.id)
    }
    if (autoRecheckOnFinish) {
      watchInstallCommandFinish(worktreeId, null)
    }
    return worktreeId
  } catch {
    toast.error(
      t(
        'auto.store.slices.worktrees.localBaseRefUnshallowFailed',
        'Could not open a terminal for this workspace'
      )
    )
    return null
  }
}

export function readTerminalCommandFinishedWorktreeId(event: Event): string | null {
  if (!(event instanceof CustomEvent)) {
    return null
  }
  const detail: unknown = event.detail
  if (typeof detail === 'object' && detail !== null && 'worktreeId' in detail) {
    return typeof detail.worktreeId === 'string' ? detail.worktreeId : null
  }
  return null
}

function watchInstallCommandFinish(worktreeId: string, environmentId: string | null): void {
  const onFinished = (event: Event): void => {
    if (readTerminalCommandFinishedWorktreeId(event) !== worktreeId) {
      return
    }
    window.removeEventListener(CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT, onFinished)
    const store = useAppStore.getState()
    void (
      environmentId
        ? store.refreshRuntimeDetectedAgents(environmentId, null, { userInitiated: true })
        : store.refreshDetectedAgents(store.activeWorktreeId, {
            wakeWslDistro: true,
            userInitiated: true
          })
    ).catch(() => {})
  }
  window.addEventListener(CERUDEN_TERMINAL_COMMAND_FINISHED_EVENT, onFinished)
}
