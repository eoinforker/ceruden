import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import {
  MAX_AGENT_HIBERNATION_IDLE_MS,
  MIN_AGENT_HIBERNATION_IDLE_MS,
  getEffectiveAgentHibernationIdleMs
} from '@/lib/agent-session/hibernation/agent-hibernation-planner'
import { useTranslate } from '@/i18n/use-translate'
import { NumberField, SettingsSwitchRow } from '../../form-controls/SettingsFormControls'
import { SearchableSetting } from '../../section-layout/SearchableSetting'
import { SettingsGroupNestedRows } from '../../section-layout/SettingsGroup'
import {
  getAgentIdleSleepDescription,
  getAgentIdleSleepSearchEntry,
  getAgentIdleSleepTitle
} from './agent-idle-sleep-copy'

const MS_PER_MINUTE = 60_000

export function AgentIdleSleepSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const enabled = settings.experimentalAgentHibernation === true
  const title = getAgentIdleSleepTitle(t)
  const description = getAgentIdleSleepDescription(t)
  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={getAgentIdleSleepSearchEntry().keywords}
    >
      <SettingsSwitchRow
        label={title}
        description={description}
        checked={enabled}
        onChange={() => updateSettings({ experimentalAgentHibernation: !enabled })}
        ariaLabel={title}
      />
      {enabled ? (
        <SettingsGroupNestedRows>
          <NumberField
            label={t('settings.agents.idleSleep.after', 'Sleep after')}
            description={t(
              'settings.agents.idleSleep.afterDescription',
              'Sooner when this computer is low on memory.'
            )}
            value={Math.round(
              getEffectiveAgentHibernationIdleMs(settings.agentHibernationIdleMs) / MS_PER_MINUTE
            )}
            min={MIN_AGENT_HIBERNATION_IDLE_MS / MS_PER_MINUTE}
            max={MAX_AGENT_HIBERNATION_IDLE_MS / MS_PER_MINUTE}
            step={1}
            suffix={t('settings.agents.idleSleep.minutes', 'minutes')}
            onChange={(minutes) =>
              updateSettings({ agentHibernationIdleMs: minutes * MS_PER_MINUTE })
            }
          />
        </SettingsGroupNestedRows>
      ) : null}
    </SearchableSetting>
  )
}
