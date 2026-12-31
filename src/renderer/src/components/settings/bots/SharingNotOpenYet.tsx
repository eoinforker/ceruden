import { useTranslate } from '@/i18n/use-translate'
import { SettingsEmptyState } from '../section-layout/SettingsEmptyState'

/** Stands in for sharing settings while this build has no Ceruden Cloud to sign in to. */
export function SharingNotOpenYet(): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsEmptyState>
      {t(
        'settings.sharedLinks.notOpenYet',
        "Sharing isn't open yet. Public links need a Ceruden account, and accounts are coming later."
      )}
    </SettingsEmptyState>
  )
}
