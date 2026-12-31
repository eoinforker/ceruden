import { useMemo } from 'react'
import type { AppState } from '@/store/types'
import { useAppStateValue, useAppStateViewActive } from '@/store/retained-views/app-state-view'
import { selectSendApprovalGuardEnvironmentIds } from '@/runtime/hosts/capabilities/send-approval-guard-hosts'
import type { RuntimeStatuses } from '@/store/slices/runtime-status/views/runtime-status-owner'
import { useAppStateValueWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { shallow, useShallow } from '@/store/shallow'
import {
  selectLiveAgentStatusEntriesForWorktree,
  selectTerminalLayoutsForWorktree
} from '@/components/sidebar/workspace-card/activity/worktree-agent-row-selectors'
import {
  selectRuntimePaneTitlesForWorktree,
  selectLivePtyIdsForWorktree
} from '@/components/sidebar/workspace-card/activity/worktree-card-status-inputs'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import { useWorktreeStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import {
  deriveNotesSendAgentTargets,
  type NotesSendAgentTarget
} from '@/lib/agent-session/messaging/notes-send-agent-targets'
import { useNow } from '@/lib/window-activity/use-now'
import { useWorktreeAgentRows } from '@/components/sidebar/workspace-card/activity/useWorktreeAgentRows'
import { orderSendTargetsByWorktreeAgentRows } from './review-notes-send-target-order'

/** Keeps the same list until something it reads really changes. */
function createTargetsSelector(
  worktreeId: string,
  chatNames: ReturnType<typeof useWorktreeStructuredChatTabNames>
) {
  let inputs: unknown[] = []
  let previous: NotesSendAgentTarget[] = []
  return (state: AppState, statuses: RuntimeStatuses) => {
    const nextInputs = [
      state.tabsByWorktree[worktreeId],
      state.unifiedTabsByWorktree[worktreeId],
      selectLiveAgentStatusEntriesForWorktree(state, worktreeId),
      selectTerminalLayoutsForWorktree(state, worktreeId),
      selectLivePtyIdsForWorktree(state, worktreeId),
      selectRuntimePaneTitlesForWorktree(state, worktreeId),
      selectSendApprovalGuardEnvironmentIds(statuses),
      state.agentStatusEpoch
    ]
    if (shallow(inputs, nextInputs)) {
      return previous
    }
    inputs = nextInputs
    // A narrow projection: only the fields target derivation reads, with the view's guard set.
    const next = deriveNotesSendAgentTargets(
      {
        agentStatusByPaneKey: state.agentStatusByPaneKey,
        tabsByWorktree: state.tabsByWorktree,
        unifiedTabsByWorktree: state.unifiedTabsByWorktree,
        terminalLayoutsByTabId: state.terminalLayoutsByTabId,
        ptyIdsByTabId: state.ptyIdsByTabId,
        runtimePaneTitlesByTabId: state.runtimePaneTitlesByTabId,
        sendApprovalGuardEnvironmentIds: selectSendApprovalGuardEnvironmentIds(statuses)
      },
      worktreeId,
      chatNames
    )
    if (
      next.length !== previous.length ||
      next.some((target, i) => !shallow(target, previous[i]))
    ) {
      previous = next
    }
    return previous
  }
}

/** The workspace's running agents in sidebar order, with whether each can take a message now. */
export function useNotesSendTargets(worktreeId: string): {
  targets: ReturnType<typeof orderSendTargetsByWorktreeAgentRows>
  now: number
} {
  const viewActive = useAppStateViewActive()
  const agentRows = useWorktreeAgentRows(worktreeId)
  const now = useNow(30_000, viewActive)
  const worktree = useAppStateValue(
    useShallow((state) => {
      const row = selectKnownWorktreeById(state, worktreeId)
      return row
        ? {
            id: row.id,
            hostId: row.hostId,
            runtimeOwnerEnvironmentId: row.runtimeOwnerEnvironmentId
          }
        : null
    })
  )
  const tabsKey = useAppStateValue((state) => state.unifiedTabsByWorktree[worktreeId])
  const chatNames = useWorktreeStructuredChatTabNames(worktree, tabsKey, true)
  const selectTargets = useMemo(
    () => createTargetsSelector(worktreeId, chatNames),
    [worktreeId, chatNames]
  )
  const sendTargets = useAppStateValueWithHostStatuses(selectTargets)
  const orderedSendTargets = useMemo(
    () => orderSendTargetsByWorktreeAgentRows(sendTargets, agentRows),
    [agentRows, sendTargets]
  )
  return { targets: orderedSendTargets, now }
}
