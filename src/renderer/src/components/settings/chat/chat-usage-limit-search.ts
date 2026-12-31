import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { NATIVE_CHAT_USAGE_LIMIT_CONTINUE_SETTING_SECTION_ID } from './native-chat-usage-limit-continue-setting-target'

export const getChatUsageLimitEntries = () => ({
  autoContinueAfterUsageLimit: {
    targetSectionId: NATIVE_CHAT_USAGE_LIMIT_CONTINUE_SETTING_SECTION_ID,
    title: translate(
      'components.settings.nativeChat.usageLimitContinueTitle',
      'Resume chats when usage limits reset'
    ),
    description: translate(
      'components.settings.nativeChat.usageLimitContinueCopy',
      'When the limit resets at a known time, Ceruden asks the agent to resume with the same models, including for subagents.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'components.settings.nativeChat.usageLimitContinueSearchLimit',
        'usage limit'
      ),
      ...translateSearchKeyword(
        'components.settings.nativeChat.usageLimitContinueSearchReset',
        'reset'
      )
    ]
  },
  limitHandover: {
    targetSectionId: 'chat-limit-handover',
    title: translate(
      'components.settings.nativeChat.limitHandoverTitle',
      'Carry on with another agent at a usage limit'
    ),
    description: translate(
      'components.settings.nativeChat.limitHandoverCopy',
      'When an agent reaches its limit partway through, the agent you pick takes over the chat. It uses that agent’s own plan and keeps the chat’s approvals. Bots keep their own agent.'
    ),
    keywords: [
      ...translateSearchKeyword('components.settings.nativeChat.limitHandoverSwitch', 'switch')
    ]
  }
})
