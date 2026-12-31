import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import { translate } from '@/i18n/i18n'
import { translateSearchKeyword } from '../../search/settings-search-keywords'

export const getCerudenAccountSettingsSearchEntries = createLocalizedCatalog(() => [
  {
    title: translate('auto.components.settings.cerudenAccount.account', 'Ceruden account'),
    description: translate(
      'auto.components.settings.cerudenAccount.searchDescription',
      'Sign in or out of the account used by Artifacts and Ceruden Relay.'
    ),
    keywords: [
      ...translateSearchKeyword(
        'auto.components.settings.cerudenAccount.keywordAccount',
        'account'
      ),
      ...translateSearchKeyword('auto.components.settings.cerudenAccount.keywordLogin', 'login'),
      ...translateSearchKeyword('auto.components.settings.cerudenAccount.keywordLogout', 'logout'),
      ...translateSearchKeyword('auto.components.settings.cerudenAccount.keywordSignIn', 'sign in'),
      ...translateSearchKeyword(
        'auto.components.settings.cerudenAccount.keywordSignOut',
        'sign out'
      ),
      ...translateSearchKeyword('auto.components.settings.cerudenAccount.keywordRelay', 'relay'),
      ...translateSearchKeyword('auto.components.settings.cerudenAccount.keywordCloud', 'cloud')
    ]
  }
])
