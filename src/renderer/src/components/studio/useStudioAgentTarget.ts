import { useCallback, useMemo } from 'react'
import { deriveNotesSendAgentTargets } from '@/lib/agent-session/messaging/notes-send-agent-targets'
import { selectSendApprovalGuardEnvironmentIds } from '@/runtime/hosts/capabilities/send-approval-guard-hosts'
import { useStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import type { AppState } from '@/store/types'
import { useAppStoreFieldsWhen } from '@/store/use-app-store-keys'
import {
  formatStudioAgentTargetLabel,
  pickPreferredStudioAgentTarget
} from './studio-agent-delivery'

type StudioTargetSlice = Readonly<
  Pick<
    AppState,
    | 'agentStatusByPaneKey'
    | 'agentStatusEpoch'
    | 'tabsByWorktree'
    | 'unifiedTabsByWorktree'
    | 'groupsByWorktree'
    | 'terminalLayoutsByTabId'
    | 'ptyIdsByTabId'
    | 'runtimePaneTitlesByTabId'
    | 'activeWorktreeId'
    | 'activeTabId'
    | 'activeTabIdByWorktree'
  >
>

/** Returns the display label of the preferred eligible agent target in `worktreeId`, or `null` if none. */
export function useStudioAgentTarget({
  enabled,
  worktreeId,
  activeGroupId
}: {
  enabled: boolean
  worktreeId: string | undefined
  activeGroupId: string | undefined
}): string | null {
  const activeWorktreeId = enabled && worktreeId ? worktreeId : ''
  const active = Boolean(activeWorktreeId)
  const runtimeStatuses = useRuntimeStatusByEnvironmentId()
  const guardIds = useMemo(
    () => (active ? selectSendApprovalGuardEnvironmentIds(runtimeStatuses) : undefined),
    [active, runtimeStatuses]
  )
  const chatNames = useStructuredChatTabNames()

  const selectTargetLabel = useCallback(
    (state: StudioTargetSlice): string | null => {
      if (!activeWorktreeId) {
        return null
      }
      const targets = deriveNotesSendAgentTargets(
        {
          agentStatusByPaneKey: state.agentStatusByPaneKey,
          tabsByWorktree: state.tabsByWorktree,
          unifiedTabsByWorktree: state.unifiedTabsByWorktree,
          terminalLayoutsByTabId: state.terminalLayoutsByTabId,
          ptyIdsByTabId: state.ptyIdsByTabId,
          runtimePaneTitlesByTabId: state.runtimePaneTitlesByTabId,
          sendApprovalGuardEnvironmentIds: guardIds
        },
        activeWorktreeId,
        chatNames
      )
      const preferred = pickPreferredStudioAgentTarget(targets, {
        activeGroupId,
        groups: state.groupsByWorktree[activeWorktreeId],
        unifiedTabs: state.unifiedTabsByWorktree[activeWorktreeId],
        focusedTabId: state.activeWorktreeId === activeWorktreeId ? state.activeTabId : null,
        worktreeActiveTabId: state.activeTabIdByWorktree[activeWorktreeId]
      })
      return preferred ? formatStudioAgentTargetLabel(preferred) : null
    },
    [activeGroupId, activeWorktreeId, chatNames, guardIds]
  )

  return useAppStoreFieldsWhen(
    active,
    [
      'agentStatusByPaneKey',
      'agentStatusEpoch',
      'tabsByWorktree',
      'unifiedTabsByWorktree',
      'groupsByWorktree',
      'terminalLayoutsByTabId',
      'ptyIdsByTabId',
      'runtimePaneTitlesByTabId',
      'activeWorktreeId',
      'activeTabId',
      'activeTabIdByWorktree'
    ],
    selectTargetLabel,
    null
  )
}
