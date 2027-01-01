// Bot settings root group for Soul and Memory, surfacing agent-managed memory status cleanly.
import { Brain, Smile } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import { botMemoryOwner } from '../../../../../shared/bots/bot-memory-owner'
import type { BotHome } from '../../settings/bots/bot-home-files'
import { useBotMemoryTopicCount } from '../../settings/bots/use-bot-memory-topics'
import { memoryValue } from '../bot-settings-row-states'
import type { BotSettingsPage } from './bot-settings-place'
import { SettingsInsetGroup, SettingsInsetRow } from './BotSettingsRows'

function MemoryFileCountRow({
  home,
  onOpen
}: {
  home: BotHome
  onOpen: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const topicFiles = useBotMemoryTopicCount(home)
  return (
    <SettingsInsetRow
      icon={<Brain />}
      title={t('settings.bots.memory', 'Memory')}
      value={memoryValue(topicFiles, 'ceruden')}
      page="memory"
      onOpen={onOpen}
    />
  )
}

export function BotSoulAndMemoryGroup({
  bot,
  home,
  open
}: {
  bot: Bot
  home: BotHome | null
  open: (page: BotSettingsPage) => void
}): React.JSX.Element {
  const t = useTranslate()
  const owner = botMemoryOwner(bot)
  return (
    <SettingsInsetGroup title={t('bots.settingsView.soulAndMemory', 'Soul and memory')}>
      {home ? (
        <SettingsInsetRow
          icon={<Smile />}
          title={t('settings.bots.soul', 'Soul')}
          page="soul"
          onOpen={() => open('soul')}
        />
      ) : null}
      {home && owner === 'ceruden' ? (
        <MemoryFileCountRow home={home} onOpen={() => open('memory')} />
      ) : (
        <SettingsInsetRow
          icon={<Brain />}
          title={t('settings.bots.memory', 'Memory')}
          value={memoryValue(null, owner)}
          page="memory"
          onOpen={() => open('memory')}
        />
      )}
    </SettingsInsetGroup>
  )
}
