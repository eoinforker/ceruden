// An unstarted chat belongs to the workspace it opened in, so moving it opens the same agent in the new
// place with the draft in hand and closes the empty one.
import { useAppStore } from '@/store/index'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { launchAgentInNewTabWithOutcome } from '@/lib/agent-session/launch/new-tab/launch-agent-in-new-tab'
import { captureAgentTabLaunchContext } from '@/lib/agent-session/launch/pane/agent-tab-launch-context'
import { afterPendingTab } from '@/runtime/workspace-layout/intents/layout-owner-pending-tabs'
import { activateAndRevealWorktreeWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { reportAgentWorkspaceActivation } from '@/lib/workspace/activation/worktree-activation-outcome'
import { getKnownExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { moveStructuredAgentLaunchDraft } from '@/lib/agent-session/launch/structured-agent-session-launch-draft'
import type { UnstartedThread } from '@/lib/agent-session/launch/unstarted-thread'
import { encodeStructuredAgentSessionOptionValue } from '../../../../../shared/agent-session/options/selection/structured-agent-session-option-codec'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { SessionOptionDescriptor } from '../../../../../shared/native-chat/input/native-chat-session-options'

/** The model choices made in this chat. Its permission mode stays behind: that is the folder's own. */
function chosenModelOptions(
  options: readonly SessionOptionDescriptor[]
): Record<string, string> | undefined {
  const chosen: Record<string, string> = {}
  for (const { id, kind, category, valueSource } of options) {
    if (
      category === undefined ||
      category === 'mode' ||
      valueSource === 'default' ||
      valueSource === 'unknown' ||
      kind.currentValue === undefined
    ) {
      continue
    }
    const encoded = encodeStructuredAgentSessionOptionValue(id, kind.currentValue)
    if (encoded !== null) {
      chosen[id] = encoded
    }
  }
  return Object.keys(chosen).length > 0 ? chosen : undefined
}

/** Opens the chat's agent in `worktreeId` with this chat's draft; the empty chat closes once the new one shows. */
export function moveUnstartedThread(args: { thread: UnstartedThread; worktreeId: string }): void {
  const { thread, worktreeId } = args
  const { agent } = thread
  const draftScope = structuredAgentSessionDraftScopeKey(thread.sessionId)
  const state = useAppStore.getState()
  // Another computer may not have the same models.
  const sameHost = getKnownExecutionHostIdForWorktree(state, worktreeId) === thread.hostId
  const chatSessionOptions = sameHost ? chosenModelOptions(thread.options) : undefined
  const outcome = launchAgentInNewTabWithOutcome({
    requestId: createNonSecureContextUuid(),
    ...captureAgentTabLaunchContext(worktreeId),
    agent,
    worktreeId,
    requestedSurface: 'chat',
    launchSource: 'native_chat',
    draftFromScope: draftScope,
    ...(chatSessionOptions ? { chatSessionOptions } : {}),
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
  if (!outcome || 'refused' in outcome || outcome.surface.kind !== 'local-chat') {
    return
  }
  afterPendingTab(outcome.surface.tabId, (shown) => {
    if (shown) {
      useAppStore.getState().closeUnifiedTab(thread.tabId)
      return
    }
    // The new chat never got a tab, so what was typed goes back to the one still open.
    void outcome.structuredSettlement?.then((settled) => {
      if ('sessionId' in settled && settled.sessionId) {
        moveStructuredAgentLaunchDraft(
          {
            sessionId: thread.sessionId,
            worktreeId: thread.worktreeId,
            executionHostId: thread.hostId
          },
          structuredAgentSessionDraftScopeKey(settled.sessionId)
        )
      }
    })
  })
}
