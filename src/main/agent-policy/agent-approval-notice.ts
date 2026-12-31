// A desktop notification when an agent's action starts waiting for the owner.
import { getRuntimeDesktopSurface } from '../runtime/construction/runtime-desktop-surface'
import type { PendingApproval } from './agent-approvals'

export function notifyHeldApproval(item: PendingApproval): void {
  const surface = getRuntimeDesktopSurface()
  const t = (key: string, fallback: string, values?: Record<string, unknown>): string =>
    surface.translateNotification?.(key, fallback, values) ??
    fallback.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(values?.[name] ?? ''))
  surface.showNotification({
    title: t('main.notifications.agentApproval.title', '{{agent}} needs your OK', {
      agent: item.agentName ?? t('main.notifications.agentApproval.agent', 'An agent')
    }),
    body: t(
      'main.notifications.agentApproval.body',
      '{{action}} in {{app}}. Settings, MCP servers.',
      {
        action: item.action,
        app: item.integrationName ?? item.integration
      }
    )
  })
}
