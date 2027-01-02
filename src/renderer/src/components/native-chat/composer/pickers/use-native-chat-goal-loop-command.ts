import { useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import {
  GOAL_LOOP_COMMAND_NAME,
  parseGoalLoopCommand
} from '../../../../../../shared/native-chat/goal-loop-types'
import type { SlashCommandSuggestion } from '../../../../../../shared/native-chat/input/commands/native-chat-slash-commands'
import type { NativeChatPickerItem } from '../../../../../../shared/native-chat/input/composer/native-chat-picker-items'
import {
  writeNativeChatComposerText,
  type NativeChatComposerInput
} from '../editor/native-chat-composer-input'
import type { NativeChatStructuredComposerTransport } from '../submit/native-chat-structured-composer-transport'
import type { NativeChatPickerState } from './use-native-chat-picker-state'
import type { NativeChatResumeCommand } from './use-native-chat-resume-command'

export function withNativeChatGoalLoopCommand(
  commands: readonly SlashCommandSuggestion[],
  t: Translate = translate
): SlashCommandSuggestion[] {
  const goalRow: SlashCommandSuggestion = {
    name: GOAL_LOOP_COMMAND_NAME,
    description: t(
      'components.native-chat.goalLoop.commandDescription',
      'Goal loop: keep iterating until your criteria are met'
    ),
    argumentHint: t(
      'components.native-chat.goalLoop.argumentHint',
      '[--verify "<cmd>"] <criteria> | pause | resume | clear'
    ),
    cerudenOwned: true
  }
  const filtered = commands.filter((command) => command.name !== GOAL_LOOP_COMMAND_NAME)
  return [goalRow, ...filtered]
}

export function useNativeChatGoalLoopCommand(args: {
  structuredTransport:
    | Pick<NativeChatStructuredComposerTransport, 'sessionId' | 'threadGoal' | 'onSubmitted'>
    | undefined
  picker: Pick<NativeChatPickerState, 'isPickedSkill' | 'completeItem'> & {
    autocomplete: { mode: string; dispatchable?: boolean }
  }
  editor: {
    textareaRef: RefObject<NativeChatComposerInput | null>
    setDraft: (value: string) => void
    setCaret: Dispatch<SetStateAction<number>>
    setActiveSuggestion: Dispatch<SetStateAction<number>>
  }
  setNotice: (notice: string | null) => void
}): NativeChatResumeCommand {
  const { structuredTransport, setNotice } = args
  const { autocomplete, isPickedSkill, completeItem } = args.picker
  const { textareaRef, setDraft, setCaret, setActiveSuggestion } = args.editor

  const clearDraft = useCallback(() => {
    setDraft('')
    setCaret(0)
    setActiveSuggestion(0)
    const input = textareaRef.current
    if (input) {
      writeNativeChatComposerText(input, '', 0)
    }
  }, [setActiveSuggestion, setCaret, setDraft, textareaRef])

  const matchesDraft = useCallback(
    (draft: string): boolean => {
      if (!structuredTransport || isPickedSkill(draft)) {
        return false
      }
      const parsed = parseGoalLoopCommand(draft)
      if (!parsed) {
        return false
      }
      // Preserve existing bare /goal mode entry on hosts with native threadGoal support.
      if (parsed.kind === 'empty' && structuredTransport.threadGoal !== undefined) {
        return false
      }
      return true
    },
    [isPickedSkill, structuredTransport]
  )

  const consume = useCallback(
    (draft: string): boolean => {
      if (!structuredTransport || isPickedSkill(draft)) {
        return false
      }
      const parsed = parseGoalLoopCommand(draft)
      if (!parsed) {
        return false
      }
      if (parsed.kind === 'empty' && structuredTransport.threadGoal !== undefined) {
        return false
      }
      const goalLoopApi = window.api?.nativeChat?.goalLoop
      if (!goalLoopApi) {
        setNotice(
          translate(
            'components.native-chat.goalLoop.unavailable',
            'Goal loop is unavailable in this session.'
          )
        )
        return true
      }

      const { sessionId } = structuredTransport
      if (parsed.kind === 'empty') {
        setNotice(
          translate(
            'components.native-chat.goalLoop.usage',
            'Use /goal [--verify "<cmd>"] <criteria>, /goal pause, /goal resume, or /goal clear.'
          )
        )
        return true
      }

      if (parsed.kind === 'pause') {
        clearDraft()
        void goalLoopApi.pause(sessionId).then((next) => {
          if (!next) {
            setNotice(
              translate(
                'components.native-chat.goalLoop.noActiveGoal',
                'No active goal loop on this thread.'
              )
            )
          } else {
            setNotice(null)
          }
        })
        return true
      }

      if (parsed.kind === 'resume') {
        clearDraft()
        void goalLoopApi.resume(sessionId, { triggerFollowUp: true }).then((next) => {
          if (!next) {
            setNotice(
              translate(
                'components.native-chat.goalLoop.noPausedGoal',
                'No paused goal loop to resume on this thread.'
              )
            )
          } else {
            setNotice(null)
          }
        })
        return true
      }

      if (parsed.kind === 'clear') {
        clearDraft()
        void goalLoopApi.clear(sessionId).then((cleared) => {
          if (!cleared) {
            setNotice(
              translate(
                'components.native-chat.goalLoop.nothingToClear',
                'No goal loop to clear on this thread.'
              )
            )
          } else {
            setNotice(null)
          }
        })
        return true
      }

      // Start autonomous multi-turn loop and send initial pass.
      clearDraft()
      setNotice(null)
      structuredTransport.onSubmitted?.()
      void goalLoopApi
        .start({
          sessionId,
          criteria: parsed.criteria,
          ...(parsed.verifyCommand ? { verifyCommand: parsed.verifyCommand } : {}),
          sendInitial: true
        })
        .catch(() => {
          setNotice(
            translate(
              'components.native-chat.goalLoop.startFailed',
              'Could not start the goal loop.'
            )
          )
        })
      return true
    },
    [clearDraft, isPickedSkill, setNotice, structuredTransport]
  )

  const interceptPick = useCallback(
    <TItem extends NativeChatPickerItem>(pick: (item: TItem) => void) =>
      (item: TItem) => {
        const leading = autocomplete.mode === 'slash' && autocomplete.dispatchable === true
        if (
          leading &&
          structuredTransport &&
          item.kind === 'command' &&
          item.cerudenOwned &&
          item.name === GOAL_LOOP_COMMAND_NAME
        ) {
          completeItem(item)
          return
        }
        pick(item)
      },
    [autocomplete, completeItem, structuredTransport]
  )

  return { matchesDraft, consume, interceptPick }
}
