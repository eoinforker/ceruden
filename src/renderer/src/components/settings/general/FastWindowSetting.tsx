import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsSwitchRow } from '../form-controls/SettingsFormControls'
import { matchesSettingsSearch } from '../search/settings-search'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { getFastWindowSearchEntry } from './fast-window-search'

export function FastWindowSetting({ query }: { query: string }): React.JSX.Element | null {
  const t = useTranslate()
  const [opens, setOpens] = useState<boolean | null>(null)
  useEffect(() => {
    const getOpens = window.api?.app?.getOpensInFastWindow
    if (!getOpens) {
      return
    }
    let left = false
    void getOpens()
      .then((kept) => {
        if (!left) {
          setOpens(kept)
        }
      })
      .catch(() => {
        if (!left) {
          setOpens(null)
        }
      })
    return () => {
      left = true
    }
  }, [])
  const entry = getFastWindowSearchEntry()
  if (opens === null || !matchesSettingsSearch(query, entry)) {
    return null
  }
  const change = (): void => {
    setOpens(!opens)
    window.api.app.setOpensInFastWindow(!opens).catch(() => {
      setOpens(opens)
      toast.error(t('settings.general.fastWindow.failed', 'Your choice could not be saved.'))
    })
  }
  return (
    <SettingsGroup title={t('settings.general.fastWindow.group', 'When Ceruden opens')}>
      <SearchableSetting {...entry}>
        <SettingsSwitchRow
          label={entry.title}
          description={entry.description}
          checked={opens}
          onChange={change}
        />
      </SearchableSetting>
    </SettingsGroup>
  )
}
