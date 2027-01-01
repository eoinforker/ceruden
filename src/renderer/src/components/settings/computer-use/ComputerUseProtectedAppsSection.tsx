import { Badge } from '../../ui/badge'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { useTranslate } from '@/i18n/use-translate'

export function ComputerUseProtectedAppsSection(): React.JSX.Element {
  const t = useTranslate()

  return (
    <SettingsGroup
      title={t('settings.computerUse.protectedAppsTitle', 'Protected apps')}
      description={t(
        'settings.computerUse.protectedAppsDescription',
        'Sensitive credential and security surfaces are always blocked from screenshots, clicks, and keystrokes.'
      )}
    >
      <SettingsRow
        label={t(
          'settings.computerUse.sensitiveBlocklistLabel',
          'Password managers and OS security prompts'
        )}
        description={t(
          'settings.computerUse.sensitiveBlocklistDescription',
          '1Password, Bitwarden, KeePassXC, Apple Passwords, Keychain Access, GNOME Keyring, UAC, polkit, macOS SecurityAgent, and locked Privacy & Security panes are hard-blocked.'
        )}
        control={
          <Badge variant="success">
            {t('settings.computerUse.alwaysProtected', 'Always protected')}
          </Badge>
        }
      />
      <SettingsRow
        label={t('settings.computerUse.allowlistLabel', 'Per-app allowlist')}
        description={t(
          'settings.computerUse.allowlistDescription',
          'Set CERUDEN_COMPUTER_USE_ALLOWED_APPS or allowedApps in computer-use-policy.json to restrict Computer Use to approved apps and refuse whole-screen captures.'
        )}
        control={null}
      />
    </SettingsGroup>
  )
}
