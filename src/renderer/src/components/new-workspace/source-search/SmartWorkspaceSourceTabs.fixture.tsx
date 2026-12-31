import { useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { getSmartWorkspaceNameModes } from './smart-workspace-localized-options'
import { SmartWorkspaceSourceTabs } from './SmartWorkspaceSourceTabs'
import type { SmartNameMode } from '../../../../../shared/new-workspace/smart-workspace-source-results'

function Preview() {
  const [mode, setMode] = useState<SmartNameMode>('smart')
  return (
    <SmartWorkspaceSourceTabs
      model={{ mode, availableModes: getSmartWorkspaceNameModes() }}
      onModeChange={setMode}
    />
  )
}

export const everySource = defineFixture({
  width: 512,
  render: () => (
    <div className="rounded-xl border border-border bg-background p-6">
      <Preview />
    </div>
  )
})
