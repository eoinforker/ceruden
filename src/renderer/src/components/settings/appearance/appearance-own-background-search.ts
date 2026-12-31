import type { SettingsSearchEntry } from '../search/settings-search'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { translateSearchKeyword } from '../search/settings-search-keywords'

const getEntries = createLocalizedCatalog((): SettingsSearchEntry[] => [
  {
    title: translate('settings.appearance.ownBackground.title', 'Background'),
    description: translate(
      'settings.appearance.ownBackground.description',
      'Put a picture or video of yours behind chats and terminals.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'settings.appearance.ownBackground.keywords.wallpaper',
        'wallpaper'
      ),
      ...translateSearchKeyword('settings.appearance.ownBackground.keywords.photo', 'photo'),
      ...translateSearchKeyword('settings.appearance.ownBackground.keywords.image', 'image'),
      ...translateSearchKeyword('settings.appearance.ownBackground.keywords.video', 'video')
    ]
  }
])

/** Empty in a paired browser, which cannot reach this computer's files. */
export function getOwnBackgroundEntries(): SettingsSearchEntry[] {
  return isWebClientLocation() ? [] : getEntries()
}
