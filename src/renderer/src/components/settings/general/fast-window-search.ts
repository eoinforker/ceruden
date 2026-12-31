import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translateSearchKeyword } from '../search/settings-search-keywords'

export const getFastWindowSearchEntry = createLocalizedCatalog(() => ({
  title: translate('settings.general.fastWindow.title', 'Open in the fast window'),
  description: translate(
    'settings.general.fastWindow.description',
    'The small window that opens at once. Turn this off to open this one instead.'
  ),
  keywords: [
    ...translateSearchKeyword('settings.general.fastWindow.keywordStart', 'start'),
    ...translateSearchKeyword('settings.general.fastWindow.keywordLaunch', 'launch'),
    ...translateSearchKeyword('settings.general.fastWindow.keywordFull', 'full window')
  ]
}))
