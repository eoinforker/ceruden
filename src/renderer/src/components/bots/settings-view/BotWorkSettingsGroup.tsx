// Bot settings: whether it hands code work to helpers, and whether it keeps Items.
import { ListTodo, Workflow } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useBotHostHas } from '@/lib/bot-host-status'
import { BOTS_WORK_STYLE_RUNTIME_CAPABILITY } from '../../../../../shared/bot-runtime-capabilities'
import type { Bot } from '../../../../../shared/bot-types'
import { botWorkStyle } from '../../../../../shared/bots/bot-work-style'
import type { BotUpdateParams } from '../../../../../shared/rpc-contract/bots-params'
import { SettingsInsetGroup, SettingsInsetRow } from './BotSettingsRows'
import { BotSettingsSwitch } from './BotSettingsSwitch'

export function BotWorkSettingsGroup({
  bot,
  update
}: {
  bot: Bot
  update: (updates: BotUpdateParams['updates']) => Promise<Bot | null>
}): React.JSX.Element | null {
  const t = useTranslate()
  const offered = useBotHostHas(bot.hostId, BOTS_WORK_STYLE_RUNTIME_CAPABILITY)
  const { useHelpers, trackItems } = botWorkStyle(bot)
  const helpersTitle = t('bots.settingsView.useHelpers.title', 'Use helpers')
  const trackTitle = t('bots.settingsView.trackItems.title', 'Track tasks and questions')
  if (!offered) {
    return null
  }
  return (
    <SettingsInsetGroup
      title={t('bots.settingsView.work', 'Work')}
      foot={t('bots.settingsView.workFoot', 'A change here starts with its next message.')}
    >
      <SettingsInsetRow
        icon={<Workflow />}
        title={helpersTitle}
        detail={t(
          'bots.settingsView.useHelpers.detail',
          'Other agents do the code work while it stays free to chat. Off, it does the work itself.'
        )}
        wrapDetail
        end={
          <BotSettingsSwitch
            checked={useHelpers}
            aria-label={helpersTitle}
            onCheckedChange={() => void update({ useHelpers: !useHelpers })}
          />
        }
      />
      <SettingsInsetRow
        icon={<ListTodo />}
        title={trackTitle}
        detail={t(
          'bots.settingsView.trackItems.detail',
          'Keeps a list of its work and what it needs from you. Off, it just answers in the chat.'
        )}
        wrapDetail
        end={
          <BotSettingsSwitch
            checked={trackItems}
            aria-label={trackTitle}
            onCheckedChange={() => void update({ trackItems: !trackItems })}
          />
        }
      />
    </SettingsInsetGroup>
  )
}
