import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'

/** Fetches the chat view while the workspace being reopened is still loading, if it has a chat to show. */
export function primeNativeChatForRestoredSession(
  session: Pick<WorkspaceSessionState, 'activeWorktreeId' | 'unifiedTabs'>
): void {
  const tabs = session.activeWorktreeId ? session.unifiedTabs?.[session.activeWorktreeId] : null
  if (tabs?.some((tab) => tab.contentType === 'agent-session')) {
    void import('../../components/native-chat/NativeChatView').catch(() => {})
  }
}
