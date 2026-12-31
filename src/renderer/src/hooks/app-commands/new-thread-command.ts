import { startNewThread } from '@/lib/agent-session/launch/new-thread'
import { isModalBackdropShown } from '@/lib/overlay-interaction/visible-overlay'
import { useAppStore } from '@/store'
import { openNewWorkspaceFromShortcut } from './new-workspace-command'

export function startNewThreadFromShortcut(): void {
  const state = useAppStore.getState()
  if (state.activeModal !== 'none' || isModalBackdropShown()) {
    return
  }
  // From an open issue the shortcut starts work on that issue.
  if (state.activeView === 'tasks' && state.taskPageData.openLinearIssue) {
    openNewWorkspaceFromShortcut(state)
    return
  }
  void startNewThread({ launchSource: 'shortcut' })
}
