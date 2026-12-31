import type React from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { SettingsRow, SettingsSegmentedControl } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { getFaceStyleEntry } from './appearance-sidebar-search'

export function FaceStyleSetting({
  settings,
  updateSettings,
  forceVisible
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
  forceVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getFaceStyleEntry()
  return (
    <SearchableSetting {...entry} forceVisible={forceVisible}>
      <SettingsRow
        label={entry.title}
        description={entry.description}
        control={
          <SettingsSegmentedControl
            ariaLabel={entry.title}
            value={settings.faceStyle ?? 'animals'}
            onChange={(faceStyle) => updateSettings({ faceStyle })}
            options={[
              { value: 'animals', label: t('settings.faceStyle.animals', 'Animals') },
              { value: 'marks', label: t('settings.faceStyle.marks', 'Marks') },
              { value: 'shapes', label: t('settings.faceStyle.shapes', 'Shapes') }
            ]}
          />
        }
      />
    </SearchableSetting>
  )
}
