import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { searchKeywords } from '../../search/settings-search-keywords'

export function getAgentIdleSleepTitle(t: Translate = translate): string {
  return t('settings.agents.idleSleep.title', 'Put idle agents to sleep')
}

export function getAgentIdleSleepDescription(t: Translate = translate): string {
  return t(
    'settings.agents.idleSleep.description',
    'Free the memory of finished agents you have not looked at for a while. They pick up where they left off when you open them.'
  )
}

export function getAgentIdleSleepSearchEntry() {
  return {
    title: getAgentIdleSleepTitle(),
    description: getAgentIdleSleepDescription(),
    keywords: searchKeywords([
      { key: 'auto.components.settings.agents.search.96ba2373b6', fallback: 'agent' },
      { key: 'auto.components.settings.agents.search.dbc8aca6b0', fallback: 'sleep' },
      { key: 'settings.agents.idleSleep.searchIdle', fallback: 'idle' },
      { key: 'settings.agents.idleSleep.searchMemory', fallback: 'memory' },
      { key: 'settings.agents.idleSleep.searchHibernate', fallback: 'hibernate' }
    ])
  }
}
