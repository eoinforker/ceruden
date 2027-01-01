import { openNativeChatAccountUsageModal } from '@/components/native-chat/usage/native-chat-account-usage-modal'
import { useNativeChatMcpTray } from '@/components/native-chat/mcp/use-native-chat-mcp-tray'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { AGENT_SESSION_MCP_RUNTIME_CAPABILITY } from '../../../../../../shared/agent-session/capabilities/agent-session-runtime-capabilities'
import { isTuiAgent } from '../../../../../../shared/agent-launch/catalog/tui-agent-config'
import { useMemo, type Dispatch, type SetStateAction } from 'react'
import {
  structuredAgentAcceptsImages,
  useHostStructuredAgent
} from '@/runtime/native-chat/agent-catalogs/use-host-structured-agent'
import type { NativeChatOptionPickerRequest } from '@/components/native-chat/session/options/controls/native-chat-option-picker-request'
import type { NativeChatHarnessSwitchControl } from '@/components/native-chat/session/options/structured/use-native-chat-harness-switch'
import type { NativeChatStructuredComposerTransport } from '@/components/native-chat/composer/submit/native-chat-structured-composer-transport'
import type { NativeChatStructuredViewProps } from '@/components/native-chat/native-chat-view-types'
import type { useStructuredAgentSession } from '@/components/native-chat/session/structured/use-structured-agent-session'
import type { NativeChatPaneForks } from '@/components/native-chat/messages/actions/use-native-chat-fork'
import type { AgentType } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { structuredAgentLabel } from '@/lib/agent-session/launch/structured-agent-session-launch-label'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { nativeChatShowsPromptSuggestions } from '../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import { useStructuredComposerTransportHandlers } from './use-structured-composer-transport-handlers'

function nativeChatSessionAttachmentNotReadyNotice(
  agent: AgentType,
  starting: boolean,
  t: Translate = translate
): string {
  const label = structuredAgentLabel(agent)
  return starting
    ? t(
        'components.native-chat.composer.sessionAttachmentsStarting',
        '{{agent}} chat is still opening. Wait for it to open, then attach the files again.',
        { agent: label }
      )
    : t(
        'components.native-chat.composer.sessionAttachmentsFailed',
        '{{agent}} chat could not open. Use Retry in the chat, then attach the files again.',
        { agent: label }
      )
}

export function nativeChatForkCommand(
  { fork, sideChat }: NativeChatPaneForks,
  isWorking: boolean,
  agent: AgentType
): NativeChatStructuredComposerTransport['fork'] {
  // Offered once the host and agent confirm they can fork, as the response action is enabled.
  if (fork?.support.kind !== 'known') {
    return undefined
  }
  return {
    run: () => {
      // Like `/btw`, a running reply forks through the newest finished one; refused, never deferred,
      // where there is none (a first reply, or an agent that forks only its latest turn).
      if (isWorking) {
        const throughItemId = sideChat?.finishedForkItemId
        if (throughItemId) {
          if (fork.pendingItemId !== null) {
            return translate('components.native-chat.fork.pending', 'Forking this chat…')
          }
          void fork.request(throughItemId)
          return null
        }
        return translate(
          'components.native-chat.fork.commandWorking',
          'Can’t fork while {{agent}} is replying. Run /fork again when it finishes.',
          { agent: structuredAgentLabel(agent) }
        )
      }
      const outcome = fork.forkLatest()
      return outcome === 'none'
        ? translate(
            'components.native-chat.fork.commandNothing',
            'There’s no response to fork yet.'
          )
        : outcome === 'pending'
          ? translate('components.native-chat.fork.pending', 'Forking this chat…')
          : null
    }
  }
}

export function useNativeChatStructuredComposerTransport(args: {
  props: Pick<
    NativeChatStructuredViewProps,
    'agent' | 'sessionId' | 'tabId' | 'target' | 'isVisible'
  >
  controller: ReturnType<typeof useStructuredAgentSession>
  /** The session's fork, run by `/fork` and `/btw`. */
  forks: NativeChatPaneForks
  /** Sends now, restarts a failed start with the message, or refuses while the chat starts. */
  sendThroughLaunch: (
    text: string,
    requiresSession: boolean,
    send: () => boolean | 'queued'
  ) => boolean | 'queued'
  starting: boolean
  transportEnabled: boolean
  worktreeId: string | undefined
  optionPickerRequest: NativeChatOptionPickerRequest | null
  setOptionPickerRequest: Dispatch<SetStateAction<NativeChatOptionPickerRequest | null>>
  harnessSwitch?: NativeChatHarnessSwitchControl | null
  onError: NativeChatStructuredComposerTransport['onError']
  reveal: { revealLatest: () => void; captureRevealLatest: () => () => void }
  /** Host reason for refusing turns and holding Send. */
  sendBlockedReason?: string | null
  /** Nothing has happened in this chat, and it is the user's own to move. */
  unstarted: boolean
}): NativeChatStructuredComposerTransport {
  const { props, controller, forks, sendThroughLaunch, starting, worktreeId, optionPickerRequest } =
    args
  const { setOptionPickerRequest, onError, harnessSwitch } = args
  const { revealLatest: onSubmitted, captureRevealLatest: captureAdmittedReveal } = args.reveal
  const { transportEnabled } = args
  const t = useTranslate()
  const sendBlockedReason =
    args.sendBlockedReason ??
    (controller.sendsHeld
      ? t('components.native-chat.composer.clearingHold', 'Clearing this chat…')
      : null)
  const hostAgent = useHostStructuredAgent(props.target, props.agent)
  const unstartedAgent =
    args.unstarted &&
    isTuiAgent(props.agent) &&
    controller.submissions.length === 0 &&
    controller.queuedMessages.cards.length === 0
      ? props.agent
      : undefined
  const acceptsImages = structuredAgentAcceptsImages(
    hostAgent,
    props.agent,
    controller.acceptsImages
  )
  // The local runtime is this build; a paired host must say it answers agentSession.mcp.
  const remoteManagesMcp =
    useStructuredAgentSessionHostCapabilityState(
      props.target.kind === 'local' ? null : props.target,
      AGENT_SESSION_MCP_RUNTIME_CAPABILITY
    ) === 'supported'
  const managesMcp =
    hostAgent?.capabilities.mcpServers === true &&
    (props.target.kind === 'local' || remoteManagesMcp)
  const mcpTray = useNativeChatMcpTray(props.sessionId, props.isVisible)
  const { fork, sideChat } = forks
  // Turned off while one shows: the read restarts without asking, and this hides what it held.
  const showsPromptSuggestions = useAppStoreKey('settings', (settings) =>
    nativeChatShowsPromptSuggestions(settings)
  )
  const {
    capturePresentation: stableCapturePresentation,
    send: stableSend,
    changeThreadGoal: stableChangeThreadGoal,
    dispatchCommand: stableDispatchCommand,
    forkRun: stableForkRun,
    refreshCommands: stableRefreshCommands,
    setCommandsMenuOpen: stableSetCommandsMenuOpen,
    onError: stableOnError,
    onSubmitted: stableOnSubmitted,
    captureAdmittedReveal: stableCaptureAdmittedReveal
  } = useStructuredComposerTransportHandlers({
    agent: props.agent,
    controller,
    forks,
    sendBlockedReason,
    starting,
    managesMcp,
    openMcpPanel: mcpTray.open,
    attachmentNotReadyNotice: () => nativeChatSessionAttachmentNotReadyNotice(props.agent, true),
    sendThroughLaunch,
    setOptionPickerRequest,
    onError,
    onSubmitted,
    captureAdmittedReveal,
    runForkCommand: () =>
      nativeChatForkCommand({ fork, sideChat }, controller.isWorking, props.agent)?.run() ?? null
  })

  const canFork = fork?.support.kind === 'known'
  const canChangeThreadGoal = controller.threadGoal?.hostChanges === true
  const accountUsage = controller.accountUsage
  const sendOut = controller.sendOut
  const sendFollowUpAction = controller.sendFollowUp.action
  const sendFollowUpOffersChoice = controller.sendFollowUp.offersChoice
  const steerInterrupts = controller.queuedMessages.steerInterrupts === true
  const optionsSurface = controller.optionSurface
  const conversationCommands = controller.conversationCommands
  const compactInstructions = controller.compactInstructions
  const optionSnapshot = controller.optionSnapshot
  const sessionCommands = controller.sessionCommands
  const commandsChecking = controller.commandsChecking
  const contextUsage = controller.contextUsage
  const promptSuggestion = showsPromptSuggestions ? controller.promptSuggestion : null

  return useMemo((): NativeChatStructuredComposerTransport => {
    const mcpPanel = managesMcp
      ? { ...mcpTray, agent: props.agent, agentLabel: structuredAgentLabel(props.agent) }
      : undefined
    return {
      accountUsage:
        accountUsage === true
          ? {
              open: () =>
                openNativeChatAccountUsageModal({
                  provider: props.agent,
                  sessionId: props.sessionId,
                  target: props.target
                })
            }
          : undefined,
      mcpPanel,
      fork: canFork ? { run: stableForkRun } : undefined,
      capturePresentation: stableCapturePresentation,
      ...(sideChat ? { sideChat } : {}),
      send: stableSend,
      dispatchCommand: stableDispatchCommand,
      ...(canChangeThreadGoal
        ? {
            threadGoal: {
              setObjective: (objective: string) =>
                stableChangeThreadGoal({ kind: 'set', objective })
            }
          }
        : {}),
      sendOut,
      sendFollowUp: { action: sendFollowUpAction, offersChoice: sendFollowUpOffersChoice },
      steerInterrupts,
      ...(sendBlockedReason !== null ? { sendBlockedReason } : {}),
      optionsSurface,
      conversationCommands,
      compactInstructions,
      optionSnapshot,
      optionPickerRequest,
      ...(harnessSwitch ? { harnessSwitch } : {}),
      sessionCommands,
      refreshCommands: stableRefreshCommands,
      setCommandsMenuOpen: stableSetCommandsMenuOpen,
      commandsChecking,
      acceptsImages,
      contextUsage,
      promptSuggestion,
      worktreeId,
      onError: stableOnError,
      onSubmitted: stableOnSubmitted,
      captureAdmittedReveal: stableCaptureAdmittedReveal,
      runtime: props.target.kind === 'local' ? 'local' : 'remote',
      sessionId: props.sessionId,
      ...(unstartedAgent ? { unstartedAgent } : {}),
      runtimeEnvironmentId:
        props.target.kind === 'local' ? null : (props.target.environmentId ?? null),
      ...(!transportEnabled
        ? {
            sessionPending: true,
            sessionPendingNotice: nativeChatSessionAttachmentNotReadyNotice(props.agent, starting)
          }
        : {})
    }
  }, [
    acceptsImages,
    accountUsage,
    canChangeThreadGoal,
    canFork,
    commandsChecking,
    compactInstructions,
    contextUsage,
    conversationCommands,
    harnessSwitch,
    managesMcp,
    mcpTray,
    optionPickerRequest,
    optionSnapshot,
    optionsSurface,
    promptSuggestion,
    props.agent,
    props.sessionId,
    props.target,
    sendBlockedReason,
    sendFollowUpAction,
    sendFollowUpOffersChoice,
    sendOut,
    sessionCommands,
    sideChat,
    stableCaptureAdmittedReveal,
    stableCapturePresentation,
    stableChangeThreadGoal,
    stableDispatchCommand,
    stableForkRun,
    stableOnError,
    stableOnSubmitted,
    stableRefreshCommands,
    stableSend,
    stableSetCommandsMenuOpen,
    starting,
    steerInterrupts,
    transportEnabled,
    unstartedAgent,
    worktreeId
  ])
}
