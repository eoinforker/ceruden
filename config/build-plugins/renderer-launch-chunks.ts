import { basename, relative, resolve } from 'node:path'
import type { Plugin } from 'vite'
import { collectReachableModules, normalizeModulePath } from './main-chunk-entry-groups'

const RENDERER_ROOT = resolve('src/renderer')

/** Lazy screens every desktop launch opens, in the order it needs them. */
const LAUNCH_SCREENS = {
  shell: [
    'app-shell/AppShellDeferredServices.tsx',
    'app-shell/startup/reconcile-hydrated-workspace-tab-models.ts',
    'components/activity/sidebar/SidebarAgentsList.tsx',
    'components/bots/SidebarBotsSectionGate.tsx',
    'components/native-chat-recovery/toast/NativeChatResumeToastHost.tsx',
    'components/native-chat/session/attention/StructuredAgentSessionAttentionBridge.tsx',
    'components/native-chat/session/status/StructuredAgentSessionStatusBridge.tsx',
    'components/onboarding/landing/Landing.tsx',
    'components/setup-guide/SetupGuideTelemetryObserver.tsx',
    'components/sidebar/setup-script-prompts/SetupScriptPromptCard.tsx',
    'components/sidebar/workspace-card/template/WorktreeCardsIntroNoticeBody.tsx',
    'components/sidebar/worktree-list/drag/worktree-status-mutation-commands.ts',
    'components/sidebar/worktree-list/listing/WorktreeList.tsx',
    'components/sidebar/worktree-list/viewport/VirtualizedWorktreeViewport.tsx',
    'components/skills/freshness/SkillFreshnessNudge.tsx',
    'components/status-bar/StatusBar.tsx',
    'components/unexpected-signout/UnexpectedSignoutCard.tsx',
    'diagnostics/typing-latency/diagnostic.ts',
    'hooks/ipc-events/app-lifetime-ipc-bridge.ts',
    'lib/agent-session/hibernation/AgentHibernationGate.tsx',
    'store/slices/jira/jira-async-actions.ts'
  ],
  chat: [
    'components/native-chat/NativeChatView.tsx',
    'components/native-chat/pane/routing/StructuredAgentSessionPaneOverlayLayer.tsx'
  ],
  workbench: [
    'components/ports/WorkspacePortScanner.tsx',
    'components/right-sidebar/RightSidebar.tsx',
    'components/right-sidebar/file-explorer/panel/FileExplorer.tsx',
    'components/right-sidebar/source-control/sync/useGitStatusPolling.ts',
    'components/terminal/workbench/Terminal.tsx',
    'store/slices/browser/browser-async-actions.ts'
  ],
  settled: [
    'components/new-workspace/composer/NewWorkspaceComposerModal.tsx',
    'components/right-sidebar/ai-vault/session-list/AiVaultSessionHistoryDialog.tsx',
    'components/status-bar/host-connections/PortsStatusSegment.tsx',
    'components/status-bar/resources/ResourceUsageStatusSegment.tsx',
    'components/worktree-jump/WorktreeJumpPalette.tsx'
  ]
}

const LAYERS = ['boot', 'shell', 'chat', 'workbench', 'settled'] as const
const OTHER_WINDOWS = ['popout', 'space', 'web-index'] as const
type OtherWindow = (typeof OTHER_WINDOWS)[number]

/** Every mix of the other windows, the fullest first. */
const WINDOW_SETS = OTHER_WINDOWS.reduce<OtherWindow[][]>(
  (sets, window) => [...sets.map((set) => [...set, window]), ...sets],
  [[]]
).sort((a, b) => b.length - a.length)

const chunkName = (layer: (typeof LAYERS)[number], windows: readonly OtherWindow[]): string =>
  ['launch', layer, ...windows].join('-')

/**
 * Packs what a launch loads into a few files; left alone it is about a thousand, and asking for
 * each one costs the window more than running it. A chunk only imports ones packed before it, and
 * code a second window also opens with stays apart, so that window loads only what it uses.
 */
export function createRendererLaunchChunks(): {
  plugin: Plugin
  codeSplitting: { groups: { name: string; test: (id: string) => boolean }[] }
} {
  const chunkByModule = new Map<string, string>()
  const plugin: Plugin = {
    name: 'ceruden-renderer-launch-chunks',
    buildEnd(error) {
      chunkByModule.clear()
      if (error) {
        return
      }
      const reach = (ids: Iterable<string>): Set<string> =>
        collectReachableModules(ids, (id) => this.getModuleInfo(id), false)
      const idByPath = new Map<string, string>()
      const reachByEntry = new Map<string, Set<string>>()
      for (const id of this.getModuleIds()) {
        idByPath.set(normalizeModulePath(relative(RENDERER_ROOT, id)), id)
        if (this.getModuleInfo(id)?.isEntry) {
          reachByEntry.set(basename(id, '.html'), reach([id]))
        }
      }
      const boot = reachByEntry.get('index')
      if (!boot) {
        return
      }
      const reachScreens = (layer: keyof typeof LAUNCH_SCREENS): Set<string> =>
        reach(
          LAUNCH_SCREENS[layer].map((path) => {
            const id = idByPath.get(`src/${path}`)
            // A moved screen would otherwise quietly go back to loading as hundreds of files.
            return id ?? this.error(`Launch screen src/renderer/src/${path} is not in the build.`)
          })
        )
      const shell = reachScreens('shell')
      const chat = reachScreens('chat')
      const workbench = reachScreens('workbench')
      const modulesByLayer = {
        boot,
        shell: shell.union(chat.intersection(workbench)),
        chat,
        workbench,
        settled: reachScreens('settled')
      }
      for (const layer of LAYERS) {
        for (const id of modulesByLayer[layer]) {
          if (!chunkByModule.has(id)) {
            const windows = OTHER_WINDOWS.filter((entry) => reachByEntry.get(entry)?.has(id))
            chunkByModule.set(id, chunkName(layer, windows))
          }
        }
      }
    }
  }
  return {
    plugin,
    codeSplitting: {
      // A group also takes its modules' imports, so whatever others share has to be claimed first.
      groups: LAYERS.flatMap((layer) =>
        WINDOW_SETS.map((windows) => {
          const name = chunkName(layer, windows)
          return { name, test: (id: string) => chunkByModule.get(id) === name }
        })
      )
    }
  }
}
