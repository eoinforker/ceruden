import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { AgentSurface } from './use-onboarding-flow-types'

/** Chat turns on the experimental Chat UI; Terminal turns it off. Unchanged choices write nothing. */
export function agentSurfaceSettingsUpdate(
  settings: Pick<GlobalSettings, 'agentDefaultSurface'> | null | undefined,
  surface: AgentSurface
): Partial<Pick<GlobalSettings, 'agentDefaultSurface'>> {
  const chat = surface === 'chat'
  return (settings?.agentDefaultSurface === 'chat') === chat ? {} : { agentDefaultSurface: surface }
}
