import { DEFAULT_AGENT_PERMISSION } from '../../../../shared/agent-launch/permissions/tui-agent-permission-choice'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

export function savedFullAccess(settings: GlobalSettings | null | undefined): boolean {
  const choice = settings?.agentPermissionDefault ?? DEFAULT_AGENT_PERMISSION
  return choice === 'full-access' || choice === 'auto'
}
