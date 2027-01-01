import { useMemo, useState } from 'react'
import { Files, GitBranch, Globe, Layers, TerminalSquare } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { useTranslate } from '@/i18n/use-translate'
import { starterWorkspaceId } from '@/lib/agent-session/launch/thread-place'
import {
  useShortcutKeyDetails,
  type ShortcutKeyComboDetails
} from '@/lib/keyboard/useShortcutLabel'
import { activateAndRevealWorktreeWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { showClientCreationActionError } from '@/lib/workspace/creation/surface-policy/client-creation-action-error'
import { cn } from '@/lib/class-names'
import { useAppStore } from '@/store/index'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { openNewTerminalTabInWorkspace } from '@/store/terminals/tabs/creation/terminal-active-workspace-creation'

type SurfaceItem = {
  id: 'files' | 'changes' | 'browser' | 'terminal' | 'artifacts'
  icon: LucideIcon
  label: string
  shortcut?: ShortcutKeyComboDetails
  onSelect: () => void
}

async function ensureStarterWorkspaceActive(): Promise<string | null> {
  const current = useAppStore.getState().activeWorktreeId
  if (current) {
    return current
  }
  const worktreeId = await starterWorkspaceId()
  if (!worktreeId) {
    return null
  }
  activateAndRevealWorktreeWithOutcome(worktreeId, {
    providesInitialSurface: true,
    sidebarRevealBehavior: 'auto'
  })
  return worktreeId
}

/** Quiet hot-keyed surface launcher shown when the right sidebar opens before a workspace is active. */
export function RightSidebarSurfaceLauncher(): React.JSX.Element {
  const t = useTranslate()
  const hasRepos = useAppStoreKey('repos', (repos) => repos.length > 0)
  const [busyId, setBusyId] = useState<SurfaceItem['id'] | null>(null)

  const filesShortcut = useShortcutKeyDetails('sidebar.explorer.toggle')
  const changesShortcut = useShortcutKeyDetails('sidebar.sourceControl.toggle')
  const browserShortcut = useShortcutKeyDetails('tab.newBrowser')
  const terminalShortcut = useShortcutKeyDetails('tab.newTerminal')

  const surfaces = useMemo<SurfaceItem[]>(() => {
    const launchInStarter = (
      id: 'browser' | 'terminal',
      openSurface: (worktreeId: string) => Promise<unknown>
    ): void => {
      if (busyId) {
        return
      }
      setBusyId(id)
      void ensureStarterWorkspaceActive()
        .then((worktreeId) => (worktreeId ? openSurface(worktreeId) : undefined))
        .catch(showClientCreationActionError)
        .finally(() => setBusyId(null))
    }

    return [
      {
        id: 'files',
        icon: Files,
        label: t('rightSidebar.surfaceLauncher.files', 'Files'),
        shortcut: filesShortcut,
        onSelect: () => {
          appStoreActions.openModal(hasRepos ? 'worktree-palette' : 'add-repo')
        }
      },
      {
        id: 'changes',
        icon: GitBranch,
        label: t('rightSidebar.surfaceLauncher.changes', 'Changes'),
        shortcut: changesShortcut,
        onSelect: () => {
          if (hasRepos) {
            appStoreActions.setRightSidebarTab('source-control')
            return
          }
          appStoreActions.openModal('add-repo')
        }
      },
      {
        id: 'browser',
        icon: Globe,
        label: t('rightSidebar.surfaceLauncher.browser', 'Browser'),
        shortcut: browserShortcut,
        onSelect: () => {
          launchInStarter('browser', (worktreeId) => {
            const state = useAppStore.getState()
            const groupId =
              state.activeGroupIdByWorktree[worktreeId] ??
              state.groupsByWorktree[worktreeId]?.[0]?.id ??
              worktreeId
            return state.openNewBrowserTabInActiveWorkspace(groupId)
          })
        }
      },
      {
        id: 'terminal',
        icon: TerminalSquare,
        label: t('rightSidebar.surfaceLauncher.terminal', 'Terminal'),
        shortcut: terminalShortcut,
        onSelect: () => {
          launchInStarter('terminal', (worktreeId) =>
            openNewTerminalTabInWorkspace(useAppStore.getState, worktreeId)
          )
        }
      },
      {
        id: 'artifacts',
        icon: Layers,
        label: t('rightSidebar.surfaceLauncher.artifacts', 'Artifacts'),
        onSelect: () => {
          appStoreActions.openArtifactsPage()
        }
      }
    ]
  }, [browserShortcut, busyId, changesShortcut, filesShortcut, hasRepos, t, terminalShortcut])

  return (
    <div
      data-right-sidebar-surface-launcher=""
      className="flex h-full flex-col justify-center px-3 py-6"
    >
      <div className="mx-auto w-full max-w-[240px] space-y-3">
        <div className="space-y-1 px-2">
          <p className="text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('rightSidebar.surfaceLauncher.heading', 'Surfaces')}
          </p>
          <p className="text-xs leading-snug text-muted-foreground">
            {t(
              'rightSidebar.surfaceLauncher.subtitle',
              'Open a surface or pick a workspace to begin.'
            )}
          </p>
        </div>

        <div className="flex flex-col gap-0.5" role="list">
          {surfaces.map((item) => {
            const Icon = item.icon
            const hasShortcut = Boolean(item.shortcut && item.shortcut.keys.length > 0)
            return (
              <button
                key={item.id}
                type="button"
                disabled={busyId !== null}
                onClick={item.onSelect}
                className={cn(
                  'group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] font-medium text-foreground transition-colors',
                  'hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  'disabled:pointer-events-none disabled:opacity-50 cursor-pointer'
                )}
              >
                <Icon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {hasShortcut && item.shortcut ? (
                  <span className="shrink-0 opacity-75 transition-opacity group-hover:opacity-100">
                    <ShortcutKeyCombo
                      keys={item.shortcut.keys}
                      doubleTap={item.shortcut.doubleTap}
                      size="compact"
                    />
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
