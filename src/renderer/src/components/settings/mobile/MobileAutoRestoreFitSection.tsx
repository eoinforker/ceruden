import { useId } from 'react'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { AUTO_RESTORE_FIT_OPTIONS, autoRestoreValueFromMs } from './mobile-auto-restore-options'
import { useTranslate } from '@/i18n/use-translate'

type MobileAutoRestoreFitSectionProps = {
  autoRestoreFitMs: number | null
  onAutoRestoreFitChange: (ms: number | null) => void
}

export function MobileAutoRestoreFitSection({
  autoRestoreFitMs,
  onAutoRestoreFitChange
}: MobileAutoRestoreFitSectionProps): React.JSX.Element {
  const t = useTranslate()
  const restoreId = useId()
  return (
    <SettingsRow
      htmlFor={restoreId}
      label={t(
        'auto.components.settings.MobilePane.ee56f1c7e4',
        'Terminal size after leaving mobile'
      )}
      description={t(
        'auto.components.settings.MobilePane.5e2c7a1f84',
        'Keep the phone size to avoid reflow or restore the desktop size. Use Restore or Restore all on the banner to resize later.'
      )}
      control={
        <Select
          value={autoRestoreValueFromMs(autoRestoreFitMs)}
          onValueChange={(v) => {
            const opt = AUTO_RESTORE_FIT_OPTIONS.find((o) => o.value === v)
            if (!opt) {
              return
            }
            onAutoRestoreFitChange(opt.ms)
          }}
        >
          <SelectTrigger id={restoreId} size="sm" className="w-60 max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {AUTO_RESTORE_FIT_OPTIONS.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  )
}
