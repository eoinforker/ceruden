import { dispatchStructuredAgentSessionComposerCommand } from '../../../../../../shared/agent-session/view/structured-agent-session-composer'
import { localizeStructuredComposerOutcome } from '@/components/native-chat/composer/submit/structured-composer-command-error-text'
import type { NativeChatOptionPickerRequest } from '@/components/native-chat/session/options/controls/native-chat-option-picker-request'
import type { NativeChatStructuredComposerTransport } from '@/components/native-chat/composer/submit/native-chat-structured-composer-transport'
import type { useStructuredAgentSession } from '@/components/native-chat/session/structured/use-structured-agent-session'
import type { AgentSessionThreadGoalOutcome } from '../../../../../../shared/agent-session/failures/agent-session-write-failure'
import type { NativeChatPaneForks } from '@/components/native-chat/messages/actions/use-native-chat-fork'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import type { AgentSessionThreadGoalChange } from '../../../../../../shared/agent-session/thread-goals/agent-session-thread-goal-wire'
import { useLatestHandler } from '@/lib/use-latest-handler'
import type { Dispatch, SetStateAction } from 'react'

/** Keep imperative composer transport callbacks stable so streaming text chunks never invalidate memoized transport consumers. */
export function useStructuredComposerTransportHandlers(args: {
  agent: AgentType
  controller: ReturnType<typeof useStructuredAgentSession>
  forks: NativeChatPaneForks
  sendBlockedReason: string | null
  starting: boolean
  managesMcp: boolean
  openMcpPanel: () => void
  attachmentNotReadyNotice: () => string
  sendThroughLaunch: (
    text: string,
    requiresSession: boolean,
    send: () => boolean | 'queued'
  ) => boolean | 'queued'
  setOptionPickerRequest: Dispatch<SetStateAction<NativeChatOptionPickerRequest | null>>
  onError: NativeChatStructuredComposerTransport['onError']
  onSubmitted: () => void
  captureAdmittedReveal: () => () => void
  runForkCommand: () => string | null
}) {
  const capturePresentation = useLatestHandler(() => args.controller.capturePresentation())
  const send = useLatestHandler(
    (
      text: string,
      attachments: Parameters<NativeChatStructuredComposerTransport['send']>[1],
      ...request: Parameters<NativeChatStructuredComposerTransport['send']> extends [
        unknown,
        unknown,
        ...infer Rest
      ]
        ? Rest
        : never
    ) => {
      if (args.sendBlockedReason !== null) {
        return false
      }
      const requiresSession =
        attachments.length > 0 ||
        request[0]?.prepareAttachments !== undefined ||
        Boolean(request[0]?.skills?.length)
      if (args.starting && requiresSession) {
        args.onError(args.attachmentNotReadyNotice())
        return false
      }
      return args.sendThroughLaunch(text, requiresSession, () =>
        args.controller.send(
          text,
          attachments.map(({ path, connectionId }) => ({
            path,
            previewUri: path,
            ...(connectionId ? { connectionId } : {})
          })),
          ...request
        )
      )
    }
  )
  const changeThreadGoal = useLatestHandler(
    (change: AgentSessionThreadGoalChange): Promise<AgentSessionThreadGoalOutcome> => {
      const goal = args.controller.threadGoal
      if (!goal?.hostChanges) {
        return Promise.resolve('refused')
      }
      return args.sendBlockedReason === null ||
        change.kind === 'clear' ||
        (change.kind === 'status' && change.status === 'paused')
        ? goal.change(change)
        : Promise.resolve('refused')
    }
  )
  const dispatchCommand = useLatestHandler(
    (text: string, onSent?: () => void, options?: { requireConfirmed?: boolean }) =>
      dispatchStructuredAgentSessionComposerCommand(
        text,
        {
          agent: args.agent,
          snapshot: args.controller.optionSnapshot,
          invokeAction: async (id) => {
            args.setOptionPickerRequest({ id, consume: () => args.setOptionPickerRequest(null) })
            return true
          },
          setOption: args.controller.setStructuredOption,
          sessionCommands: args.controller.sessionCommands,
          conversationCommands: args.controller.conversationCommands,
          compactInstructions: args.controller.compactInstructions,
          runConversationCommand: args.controller.runConversationCommand,
          ...(args.controller.threadGoal?.hostChanges
            ? {
                changeThreadGoal: async (change: AgentSessionThreadGoalChange) =>
                  (await changeThreadGoal(change)) === 'accepted'
              }
            : {}),
          ...(args.managesMcp ? { openMcpPanel: args.openMcpPanel } : {})
        },
        onSent,
        options
      ).then(localizeStructuredComposerOutcome)
  )
  const forkRun = useLatestHandler(args.runForkCommand)
  const refreshCommands = useLatestHandler(() => args.controller.refreshCommands())
  const setCommandsMenuOpen = useLatestHandler((open: boolean) =>
    args.controller.setCommandsMenuOpen(open)
  )
  const onError = useLatestHandler(args.onError)
  const onSubmitted = useLatestHandler(args.onSubmitted)
  const captureAdmittedReveal = useLatestHandler(args.captureAdmittedReveal)

  return {
    capturePresentation,
    send,
    changeThreadGoal,
    dispatchCommand,
    forkRun,
    refreshCommands,
    setCommandsMenuOpen,
    onError,
    onSubmitted,
    captureAdmittedReveal
  }
}
