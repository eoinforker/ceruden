import {
  Activity,
  BookMarked,
  Files,
  GitBranch,
  House,
  LayoutGrid,
  ListChecks,
  MessagesSquare,
  Plug,
  Users,
  Workflow
} from 'lucide-react'
import type { Translate } from '@/i18n/use-translate'
import { AgentSessionHistoryIcon } from './agent-session-history-icon'
import type { ActivityBarItem } from './activity-bar-buttons'

export function getDefaultRightSidebarActivityItems({
  t,
  explorerShortcut,
  sourceControlShortcut,
  checksShortcut,
  portsShortcut,
  isBot = false,
  showsHomeTab = isBot,
  needsYou = 0,
  connectorsNeedingOwner = 0,
  showsPeopleTab = false
}: {
  t: Translate
  explorerShortcut: string
  sourceControlShortcut: string
  checksShortcut: string
  portsShortcut: string
  isBot?: boolean
  showsHomeTab?: boolean
  needsYou?: number
  connectorsNeedingOwner?: number
  /** The owner's window on the host of a shared-capable agent: who has access, and their workspaces. */
  showsPeopleTab?: boolean
}): ActivityBarItem[] {
  return [
    {
      id: 'explorer',
      icon: Files,
      title: t('bots.files.tab', 'Files'),
      shortcut: explorerShortcut === 'Unassigned' ? '' : explorerShortcut,
      onBotPage: true,
      labeledTab: true
    },
    {
      id: 'bot-activity',
      icon: showsHomeTab ? House : Activity,
      title: showsHomeTab ? t('bots.items.tab', 'Home') : t('bots.activity.title', 'Activity'),
      shortcut: '',
      botOnly: true,
      labeledTab: showsHomeTab,
      ...(needsYou > 0
        ? {
            count: needsYou,
            countLabel: t('bots.connectors.needYou', '{{count}} need you', {
              count: needsYou,
              defaultValue_one: '{{count}} needs you'
            })
          }
        : {})
    },
    {
      id: 'bot-connectors',
      icon: Plug,
      title: t('bots.connectors.tab', 'Connectors'),
      shortcut: '',
      botPageOnly: true,
      labeledTab: isBot,
      ...(connectorsNeedingOwner > 0
        ? {
            count: connectorsNeedingOwner,
            countLabel: t('bots.connectors.needYou', '{{count}} need you', {
              count: connectorsNeedingOwner,
              defaultValue_one: '{{count}} needs you'
            })
          }
        : {})
    },
    {
      id: 'bot-chats',
      icon: MessagesSquare,
      title: t('bots.chats.title', 'Chats'),
      shortcut: '',
      botPageOnly: true,
      labeledTab: isBot
    },
    ...(showsPeopleTab
      ? [
          {
            id: 'bot-people' as const,
            icon: Users,
            title: t('bots.people.tab', 'People'),
            shortcut: '',
            botPageOnly: true,
            labeledTab: isBot
          }
        ]
      : []),
    {
      id: 'vault',
      icon: AgentSessionHistoryIcon,
      title: t('auto.components.right.sidebar.index.aiVaultSessionHistory', 'Agents'),
      shortcut: '',
      labeledTab: true
    },
    {
      id: 'workspaces',
      icon: Workflow,
      title: t('auto.components.right.sidebar.index.folderWorkspaces', 'Attached worktrees'),
      shortcut: '',
      folderOnly: true,
      labeledTab: true
    },
    {
      id: 'pr-checks',
      icon: ListChecks,
      title: t('auto.components.right.sidebar.index.parentPrChecks', 'PR Checks'),
      shortcut: '',
      folderOnly: true,
      labeledTab: true
    },
    {
      id: 'source-control',
      icon: GitBranch,
      title: t('auto.components.right.sidebar.index.0314901467', 'Source Control'),
      shortcut: sourceControlShortcut === 'Unassigned' ? '' : sourceControlShortcut,
      gitOnly: true,
      labeledTab: true
    },
    {
      id: 'checks',
      icon: ListChecks,
      title: t('auto.components.right.sidebar.index.83a10e3c44', 'Checks'),
      shortcut: checksShortcut === 'Unassigned' ? '' : checksShortcut,
      gitOnly: true,
      labeledTab: true
    },
    {
      id: 'ports',
      icon: Plug,
      title: t('auto.components.right.sidebar.index.441733b630', 'Ports'),
      shortcut: portsShortcut === 'Unassigned' ? '' : portsShortcut,
      remoteHostOnly: true,
      labeledTab: true
    },
    {
      id: 'memory',
      icon: BookMarked,
      title: t('projectMemory.title', 'Project memory'),
      shortcut: '',
      labeledTab: true
    },
    {
      id: 'tasks-artifacts',
      icon: LayoutGrid,
      title: t('rightSidebar.tasksArtifacts.title', 'Tasks & Artifacts'),
      shortcut: '',
      labeledTab: true
    }
  ]
}
