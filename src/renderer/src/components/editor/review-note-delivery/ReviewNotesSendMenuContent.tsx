import { toast } from 'sonner'
import { useAppStore } from '@/store/index'
import { getStructuredChatTabNames } from '@/runtime/native-chat/naming/structured-chat-name-observation'
import { QuickLaunchAgentMenuItems } from '@/components/agent/launch-menu/AgentMenuItems'
import { DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { focusTerminalTabSurface } from '@/components/terminal-pane/input/focus/focus-terminal-tab-surface'
import '@/lib/agent-session/messaging/terminal/active-agent-note-send'
import {
  activeAgentNotesSendFailureMessage,
  type ActiveAgentNotesSendResult
} from '@/lib/agent-session/messaging/terminal/active-agent-note-send-result'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import {
  deriveNotesSendAgentTargets,
  type NotesSendAgentTarget
} from '@/lib/agent-session/messaging/notes-send-agent-targets'
import { agentKindForAgentType } from '@/lib/agent-status/aggregation/worktree-agent-status'
import { track } from '@/diagnostics/telemetry/telemetry'
import type { LaunchSource } from '../../../../../shared/telemetry/schemas/telemetry-property-schemas'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { agentSendDisabledReasonLabel } from '@/lib/agent-session/messaging/agent-send-disabled-reason-label'
import { addQuoteToAgent } from '@/components/native-chat/selection-quotes/native-chat-workspace-selection'
import React, { useCallback } from 'react'
import { AgentTargetMenuItems } from './AgentTargetMenuItems'
import { useNotesSendTargets } from './use-notes-send-targets'

export function ReviewNotesSendMenuContent({
  worktreeId,
  groupId,
  prompt,
  promptDelivery = 'submit-after-ready',
  launchSource = 'notes_send',
  canSendPrompt,
  onPromptDelivered,
  onPromptHandedOff,
  mode = 'send'
}: {
  worktreeId: string
  groupId: string
  prompt: string
  /** 'add-to-chat' puts the prompt where the picked or new agent takes input, never sending it. */
  mode?: 'send' | 'add-to-chat'
  promptDelivery?: 'auto-submit' | 'draft' | 'submit-after-ready'
  launchSource?: LaunchSource
  canSendPrompt?: () => boolean
  onPromptDelivered?: () => void
  /** Given each send's own result the moment its prompt is handed to an agent. */
  onPromptHandedOff?: (delivered: Promise<unknown>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const hasPrompt = prompt.trim().length > 0

  const { targets: orderedSendTargets, now } = useNotesSendTargets(worktreeId)

  const runNotesSend = useCallback(
    (
      send: () => Promise<ActiveAgentNotesSendResult>,
      onSent: () => void,
      options: { explicitTarget?: boolean; structured?: boolean } = {}
    ) => {
      // Settle the loading toast in place: immediate sends can resolve before Sonner mounts, racing a separate dismissal.
      const pending = toast.loading(
        translate(
          'auto.components.editor.ReviewNotesSendMenuContent.50f7e753ea',
          'Sending notes...'
        )
      )

      const sending = Promise.resolve()
        .then(send)
        .then((result) => {
          if (result.status === 'sent') {
            onSent()
            toast.success(
              translate(
                'auto.components.editor.ReviewNotesSendMenuContent.bb9c69a0c9',
                'Notes sent.'
              ),
              { id: pending }
            )
            return
          }

          if (options.structured && result.status === 'unconfirmed') {
            toast.dismiss(pending)
            return
          }

          // Use a typed toast update; toast.message preserves the loading spinner.
          toast.info(
            activeAgentNotesSendFailureMessage(result.status, {
              explicitTarget: options.explicitTarget,
              code: result.code
            }),
            { id: pending }
          )
        })
        .catch(() => {
          console.error('Failed to send notes:', { code: 'runtime-unverifiable' })
          toast.error(
            activeAgentNotesSendFailureMessage('status-unavailable', {
              explicitTarget: options.explicitTarget,
              code: 'runtime-unverifiable'
            }),
            { id: pending }
          )
        })
      onPromptHandedOff?.(sending)
    },
    [onPromptHandedOff]
  )

  const sendToAgentTarget = (target: NotesSendAgentTarget): void => {
    if (!hasPrompt || target.status !== 'eligible') {
      return
    }

    const currentEligibility = resolveCurrentSendTargetEligibility(target, worktreeId)
    if (currentEligibility.status !== 'eligible') {
      toast.message(currentEligibility.disabledReason)
      return
    }
    if (mode === 'add-to-chat') {
      void addQuoteToAgent(worktreeId, target.messageTarget, prompt).then((result) => {
        if (result.status !== 'sent') {
          toast.info(
            activeAgentNotesSendFailureMessage(result.status, {
              explicitTarget: true,
              subject: 'selection'
            })
          )
        }
      })
      return
    }

    if (canSendPrompt && !canSendPrompt()) {
      return
    }
    runNotesSend(
      () => sendMessageToAgent({ worktreeId, prompt, target: target.messageTarget }),
      () => {
        onPromptDelivered?.()
        // Match sidebar telemetry for follow-up notes sent through the dropdown.
        track('agent_prompt_sent', {
          agent_kind: agentKindForAgentType(target.agentType),
          launch_source: launchSource,
          request_kind: 'followup'
        })
      },
      { explicitTarget: true, structured: target.messageTarget.kind === 'structured-session' }
    )
  }

  return (
    <>
      <DropdownMenuLabel>
        {mode === 'add-to-chat'
          ? t('components.native-chat.addSelectionToChat', 'Add to chat')
          : t('auto.components.editor.ReviewNotesSendMenuContent.03378aea75', 'Send notes to')}
      </DropdownMenuLabel>
      <AgentTargetMenuItems
        sendTargets={orderedSendTargets}
        now={now}
        disabled={!hasPrompt}
        onPick={sendToAgentTarget}
      />
      <DropdownMenuSeparator />
      <DropdownMenuLabel>
        {t('auto.components.editor.ReviewNotesSendMenuContent.a49800405b', 'New agent')}
      </DropdownMenuLabel>
      <QuickLaunchAgentMenuItems
        worktreeId={worktreeId}
        groupId={groupId}
        onFocusTerminal={focusTerminalTabSurface}
        prompt={prompt}
        promptDelivery={mode === 'add-to-chat' ? 'draft' : promptDelivery}
        launchSource={launchSource}
        canSendPrompt={canSendPrompt}
        onPromptDelivered={onPromptDelivered}
        onPromptHandedOff={onPromptHandedOff}
        disabled={!hasPrompt}
      />
    </>
  )
}

function resolveCurrentSendTargetEligibility(
  target: NotesSendAgentTarget,
  worktreeId: string
): { status: 'eligible' } | { status: 'disabled'; disabledReason: string } {
  const goneReason =
    target.messageTarget.kind === 'terminal'
      ? translate(
          'auto.components.editor.ReviewNotesSendMenu.terminalGone',
          'Terminal is no longer available'
        )
      : translate('auto.components.editor.ReviewNotesSendMenu.chatGone', 'Chat is no longer open')
  const state = useAppStore.getState()
  const currentTarget = deriveNotesSendAgentTargets(
    state,
    worktreeId,
    getStructuredChatTabNames()
  ).find((candidate) => candidate.paneKey === target.paneKey)
  if (currentTarget) {
    return currentTarget.status === 'eligible'
      ? { status: 'eligible' }
      : {
          status: 'disabled',
          disabledReason: currentTarget.disabledReason
            ? agentSendDisabledReasonLabel(currentTarget.disabledReason)
            : goneReason
        }
  }

  return { status: 'disabled', disabledReason: goneReason }
}
