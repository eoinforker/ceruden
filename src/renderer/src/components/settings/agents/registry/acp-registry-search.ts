import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const ACP_REGISTRY_SECTION_ID = 'agents-acp-registry'

export function getAcpRegistrySearchEntry() {
  return {
    targetSectionId: ACP_REGISTRY_SECTION_ID,
    title: translate('settings.agents.acpRegistry.title', 'ACP Registry'),
    description: translate(
      'settings.agents.acpRegistry.description',
      'Search and add open Agent Client Protocol agents directly into Ceruden.'
    ),
    keywords: [
      ...translateSearchKeyword('settings.agents.acpRegistry.title', 'ACP Registry', {
        aliases: ['acp', 'registry', 'agent client protocol', 'npx', 'uvx', 'binary']
      }),
      ...translateSearchKeyword('auto.components.settings.agents.search.a6d594c17d', 'install')
    ]
  }
}
