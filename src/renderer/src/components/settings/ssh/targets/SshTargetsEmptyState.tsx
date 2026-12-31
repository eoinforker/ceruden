import { useTranslate } from '@/i18n/use-translate'
import { SettingsEmptyState } from '../../section-layout/SettingsEmptyState'

export function SshTargetsEmptyState(): React.JSX.Element {
  const t = useTranslate()
  return (
    <SettingsEmptyState>
      {t('settings.ssh.empty', 'No SSH hosts yet. Add one to run agents on another computer.')}
    </SettingsEmptyState>
  )
}
