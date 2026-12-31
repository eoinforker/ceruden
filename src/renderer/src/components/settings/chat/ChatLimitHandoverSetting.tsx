import type React from 'react'
import { useEffect, useId } from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import {
  chatProviderAgents,
  useHostStructuredAgentsVersion
} from '@/runtime/native-chat/agent-catalogs/chat-provider-agents'
import { useRuntimeStatusByEnvironmentId } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { useAppStore } from '@/store/index'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { readNativeDetectedAgents } from '@/store/slices/agent-inventory/local-detected-agent-store-state'
import { useTranslate } from '@/i18n/use-translate'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import type { SettingsHostScope } from '../host-scope/settings-host-scope'
import {
  getHostSettingUnsupportedNote,
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../host-scope/use-host-setting'
import { getChatBehaviorEntriesByKey } from './chat-behavior-search'

const OFF = 'off'

export function ChatLimitHandoverSetting({
  settings,
  updateSettings,
  hostScope,
  forceVisible
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
  /** The host that runs a chat hands it on, so the choice is kept there. */
  hostScope: SettingsHostScope
  forceVisible: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const labelId = useId()
  const entry = getChatBehaviorEntriesByKey().limitHandover
  const hostLabel = useSettingsHostLabel(hostScope.target)
  const { setting, update } = useHostSetting({
    owner: hostScope.target,
    settingKey: 'nativeChatLimitHandoverAgent',
    localSettings: settings,
    updateLocalSettings: updateSettings,
    updateFailedMessage: getHostSettingUpdateFailedMessage(hostLabel, t)
  })
  useHostStructuredAgentsVersion()
  const hostId =
    hostScope.target.kind === 'environment'
      ? toRuntimeExecutionHostId(hostScope.target.environmentId)
      : LOCAL_EXECUTION_HOST_ID
  const statuses = useRuntimeStatusByEnvironmentId()
  const chatAgents: string[] = chatProviderAgents(hostId, statuses)
  useEffect(() => {
    void useAppStore.getState().ensureNativeDetectedAgents()
  }, [])
  const detected = useAppStoreFields(['localDetectedAgentIdsByContext'], readNativeDetectedAgents)
  // Only this computer's installed agents are known here; another host checks its own.
  const installed = hostScope.target.kind === 'local' ? detected : null
  const value = setting.state === 'ready' ? (setting.value ?? OFF) : ''
  const agents = getAgentCatalog().filter(
    (agent) =>
      agent.id === value ||
      (chatAgents.includes(agent.id) && (!installed || installed.includes(agent.id)))
  )
  return (
    <SearchableSetting
      {...entry}
      id={entry.targetSectionId}
      forceVisible={forceVisible}
      className="max-w-none"
    >
      <SettingsRow
        label={entry.title}
        description={
          setting.state === 'unsupported'
            ? getHostSettingUnsupportedNote(hostLabel, t)
            : entry.description
        }
        labelId={labelId}
        control={
          <Select
            value={value}
            disabled={setting.state !== 'ready' || !hostScope.available}
            onValueChange={(next) => void update(next === OFF ? null : next)}
          >
            <SelectTrigger size="sm" className="min-w-32" aria-labelledby={labelId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={OFF}>
                {t('components.settings.nativeChat.limitHandoverOff', 'Off')}
              </SelectItem>
              {agents.map((agent) => (
                <SelectItem key={agent.id} value={agent.id}>
                  <span className="inline-flex items-center gap-2">
                    <AgentIcon agent={agent.id} size={14} />
                    {agent.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}
