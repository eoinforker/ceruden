import type React from 'react'
import { Blocks, BookOpen, CalendarClock, Files, List, Smartphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { useTranslate } from '@/i18n/use-translate'
import type { AppRailDestinationId } from './app-rail-layout'

const DESTINATION_ICON: Record<AppRailDestinationId, LucideIcon> = {
  tasks: List,
  automations: CalendarClock,
  artifacts: Files,
  skills: BookOpen,
  plugins: Blocks,
  mobile: Smartphone
}

export function railDestinationLabel(
  id: AppRailDestinationId,
  t: ReturnType<typeof useTranslate>
): string {
  switch (id) {
    case 'tasks':
      return t('auto.components.sidebar.SidebarNav.fee535205b', 'Tasks')
    case 'automations':
      return t('auto.components.sidebar.SidebarNav.f323383e9a', 'Automations')
    case 'artifacts':
      return t('auto.components.sidebar.SidebarNav.artifacts', 'Artifacts')
    case 'skills':
      return t('auto.components.sidebar.SidebarNav.skills', 'Skills')
    case 'plugins':
      return t('auto.components.settings.PluginsSettingsSection.title', 'Plugins')
    case 'mobile':
      return t('auto.components.sidebar.SidebarNav.1b5c41caee', 'Ceruden Mobile')
  }
}

export function RailDestinationIcon({
  id,
  ...props
}: {
  id: AppRailDestinationId
  size?: number
  strokeWidth?: number
  className?: string
}): React.JSX.Element {
  const Icon = DESTINATION_ICON[id]
  return <Icon {...props} aria-hidden />
}
