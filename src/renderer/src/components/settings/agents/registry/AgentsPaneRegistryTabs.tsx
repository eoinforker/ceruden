import { useState } from 'react'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { SettingsSegmentedControl } from '../../form-controls/SettingsFormControls'
import type { SettingsHostScope } from '../../host-scope/settings-host-scope'
import { AcpRegistrySection } from './AcpRegistrySection'

type AgentsPaneTab = 'agents' | 'registry'

export function AgentsPaneRegistryTabs({
  hostScope,
  children
}: {
  hostScope: SettingsHostScope
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const [activeTab, setActiveTab] = useState<AgentsPaneTab>('agents')
  const searchQuery = useAppStoreKey('settingsSearchQuery')
  const showAcpRegistry =
    hostScope.target.kind === 'local' &&
    !isPairedWebClientWindow() &&
    typeof window !== 'undefined' &&
    Boolean(window.api?.acpRegistry)
  const isSearching = searchQuery.trim().length > 0

  if (!showAcpRegistry) {
    return <div className="space-y-10">{children}</div>
  }

  return (
    <div className="space-y-10">
      {!isSearching ? (
        <div className="flex items-center justify-between gap-3">
          <SettingsSegmentedControl<AgentsPaneTab>
            size="sm"
            ariaLabel={t('settings.agents.viewSwitcher', 'Agents settings view')}
            value={activeTab}
            onChange={setActiveTab}
            options={[
              {
                value: 'agents',
                label: t('settings.agents.tabInstalledAndSettings', 'Installed & settings')
              },
              {
                value: 'registry',
                label: t('settings.agents.acpRegistry.title', 'ACP Registry')
              }
            ]}
          />
        </div>
      ) : null}
      {isSearching || activeTab === 'registry' ? (
        <AcpRegistrySection hostScope={hostScope} />
      ) : null}
      {isSearching || activeTab === 'agents' ? children : null}
    </div>
  )
}
