import { useCallback, useMemo } from 'react'
import { useNativeChatViewGuard } from '../pane/ownership/native-chat-view-memory'
import { toast } from 'sonner'
import { revealFloatingWorkspacePanel } from '@/components/floating-terminal/workspace/floating-workspace-panel-reveal'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { persistAgentLaunchTabOrder } from '@/lib/agent-session/launch/pane/launch-agent-tab-order'
import { createWebRuntimeSessionTerminalOnHost } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-creation'
import { notifyWebRuntimeTerminalCreateFailure } from '@/runtime/hosted-terminals/creation/web-runtime-terminal-create-failure-notice'
import { startStoppedWslHostForUserAct } from '@/runtime/hosts/wsl/wsl-host-user-start'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../../shared/workspace/identity/floating-workspace-id'

export type NativeChatHostCommandTerminal = {
  opening: boolean
  /** `readEnv` runs once the press is admitted and its host is up. */
  open: (
    command: string,
    readEnv?: () => Promise<Record<string, string> | undefined>
  ) => Promise<boolean>
}

/** Opens a visible terminal on the chat's own host running a setup command; falls back to the floating workspace on local no-project chats. */
export function useNativeChatHostCommandTerminal(input: {
  target: RuntimeClientTarget
  worktreeId: string | null
  groupId?: string
}): NativeChatHostCommandTerminal | null {
  const { worktreeId, groupId } = input
  const environmentId = input.target.kind === 'environment' ? input.target.environmentId : null
  const canOpen = Boolean(worktreeId) || environmentId === null
  // Kept with the chat tab, read synchronously: a notice and a transcript row can both press, and a view that
  // replaced a released one must not open a second terminal.
  const [opening, setOpening, readOpening] = useNativeChatViewGuard('host-command-terminal', false)
  const open = useCallback(
    (command: string, readEnv?: () => Promise<Record<string, string> | undefined>) => {
      if (!canOpen || readOpening()) {
        return Promise.resolve(false)
      }
      setOpening(true)
      return (async () => {
        if (environmentId && !(await startStoppedWslHostForUserAct(environmentId))) {
          return false
        }
        const env = await readEnv?.()
        if (environmentId) {
          if (!worktreeId) {
            return false
          }
          const outcome = await createWebRuntimeSessionTerminalOnHost(
            {
              worktreeId,
              environmentId,
              targetGroupId: groupId,
              command,
              ...(env && { env }),
              viewMode: 'terminal',
              activate: true
            },
            { notifyFailure: false }
          )
          if (outcome.status === 'failed') {
            notifyWebRuntimeTerminalCreateFailure(outcome.message, { environmentId, worktreeId })
            return false
          }
        } else {
          const store = useAppStore.getState()
          const targetWorktreeId =
            worktreeId ?? store.activeWorktreeId ?? FLOATING_TERMINAL_WORKTREE_ID
          const tab = store.createTab(
            targetWorktreeId,
            worktreeId ? groupId : undefined,
            undefined,
            {
              pendingStartup: { command, ...(env && { env }) },
              viewMode: 'terminal'
            }
          )
          store.setActiveTabType('terminal', targetWorktreeId)
          if (targetWorktreeId === FLOATING_TERMINAL_WORKTREE_ID) {
            revealFloatingWorkspacePanel(store)
          } else {
            persistAgentLaunchTabOrder(targetWorktreeId, tab.id)
          }
        }
        return true
      })()
        .catch(() => {
          toast.error(
            translate(
              'auto.store.slices.worktrees.localBaseRefUnshallowFailed',
              'Could not open a terminal for this workspace'
            )
          )
          return false
        })
        .finally(() => setOpening(false))
    },
    [canOpen, worktreeId, groupId, environmentId, readOpening, setOpening]
  )
  return useMemo(() => (canOpen ? { opening, open } : null), [canOpen, opening, open])
}
