import { Archive, FileUp, Palette, Plug } from 'lucide-react'
import { applyAtmosphere, ATMOSPHERES } from '@/app-shell/appearance/atmosphere'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type { CmdJQuickAction } from '@/components/cmd-j/quick-actions'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStore } from '@/store/index'

const CLIENT_UNSUPPORTED = { available: false, reason: 'client-action-unsupported' } as const
const AVAILABLE = { available: true } as const
const OK = { status: 'ok' } as const

function atmosphereLabel(id: string, t: Translate): string {
  const known: Record<string, string> = {
    daylight: t('perient.atmosphere.daylight', 'Daylight'),
    night: t('perient.atmosphere.night', 'Night'),
    hazel: t('perient.atmosphere.hazel', 'Hazel'),
    split: t('perient.atmosphere.split', 'Split'),
    north: t('perient.atmosphere.north', 'North'),
    wisteria: t('perient.atmosphere.wisteria', 'Wisteria'),
    paper: t('perient.atmosphere.paper', 'Paper'),
    moss: t('perient.atmosphere.moss', 'Moss')
  }
  return known[id] ?? id.charAt(0).toUpperCase() + id.slice(1)
}

export type CerudenQuickActionsOptions = Readonly<{
  mcpServersAvailable: boolean
  openImportChats?: () => void
  t?: Translate
}>

/** Command palette quick actions for live Ceruden desktop capabilities (no dead or no-op entries). */
export function buildCerudenQuickActions({
  mcpServersAvailable,
  openImportChats,
  t = translate
}: CerudenQuickActionsOptions): CmdJQuickAction[] {
  const actions: CmdJQuickAction[] = [
    {
      id: 'ceruden-open-mcp-marketplace',
      kind: 'action',
      title: t('perient.commandPalette.openMcpMarketplace', 'Ceruden: Open MCP Marketplace'),
      description: t(
        'perient.commandPalette.openMcpMarketplaceDescription',
        'Open MCP servers settings to browse the catalog and Official Registry.'
      ),
      icon: Plug,
      verbKeywords: [
        'ceruden mcp marketplace',
        'open mcp marketplace',
        'mcp marketplace',
        'mcp catalog',
        'mcp registry',
        'ceruden mcp'
      ],
      isAvailable: () => (mcpServersAvailable ? AVAILABLE : CLIENT_UNSUPPORTED),
      run: async () => {
        if (!mcpServersAvailable) {
          return { status: 'unavailable', reason: 'client-action-unsupported' }
        }
        appStoreActions.openSettingsTarget({ pane: 'mcp-servers', repoId: null })
        appStoreActions.openSettingsPage()
        return OK
      }
    }
  ]

  if (openImportChats) {
    actions.push({
      id: 'ceruden-import-chats',
      kind: 'action',
      title: t('perient.commandPalette.importChats', 'Ceruden: Import Chats'),
      description: t(
        'perient.commandPalette.importChatsDescription',
        'Import conversations from ChatGPT, Claude, Gemini, Grok, Perplexity, Markdown, or JSONL.'
      ),
      icon: FileUp,
      verbKeywords: [
        'ceruden import chats',
        'import chats',
        'import conversations',
        'chatgpt import',
        'claude import',
        'gemini takeout'
      ],
      isAvailable: () => (isWebClientLocation() ? CLIENT_UNSUPPORTED : AVAILABLE),
      run: async () => {
        if (isWebClientLocation()) {
          return { status: 'unavailable', reason: 'client-action-unsupported' }
        }
        queueMicrotask(openImportChats)
        return OK
      }
    })
  }

  actions.push({
    id: 'ceruden-open-ai-vault',
    kind: 'action',
    title: t('perient.commandPalette.openAiVault', 'Ceruden: Open AI Vault'),
    description: t(
      'perient.commandPalette.openAiVaultDescription',
      'Search saved and imported agent conversations in the sidebar.'
    ),
    icon: Archive,
    verbKeywords: ['ceruden ai vault', 'open ai vault', 'ai vault', 'imported chats'],
    isAvailable: () => (isWebClientLocation() ? CLIENT_UNSUPPORTED : AVAILABLE),
    run: async () => {
      if (isWebClientLocation()) {
        return { status: 'unavailable', reason: 'client-action-unsupported' }
      }
      appStoreActions.showAiVaultSearch()
      if (useAppStore.getState().activeView === 'settings') {
        appStoreActions.closeSettingsPage()
      }
      return OK
    }
  })

  for (const atmosphere of ATMOSPHERES) {
    const name = atmosphereLabel(atmosphere.id, t)
    const lower = name.toLowerCase()
    actions.push({
      id: `ceruden-atmosphere-${atmosphere.id}`,
      kind: 'action',
      title: t('perient.commandPalette.switchAtmosphere', 'Ceruden: Switch Atmosphere: {{name}}', {
        name
      }),
      description: t(
        'perient.commandPalette.switchAtmosphereDescription',
        'Switch the workspace atmosphere to {{name}}.',
        { name }
      ),
      icon: Palette,
      verbKeywords: [
        `ceruden atmosphere ${lower}`,
        `switch atmosphere ${lower}`,
        `ceruden ${lower}`,
        `atmosphere ${lower}`,
        'switch atmosphere',
        'ceruden atmosphere',
        `theme ${lower}`
      ],
      isAvailable: () => AVAILABLE,
      run: async () => {
        const settings = useAppStore.getState().settings
        const terminalSettings =
          settings?.terminalThemeDark !== undefined && settings.terminalThemeLight !== undefined
            ? {
                terminalThemeDark: settings.terminalThemeDark,
                terminalThemeLight: settings.terminalThemeLight,
                terminalPluginPalettes: settings.terminalPluginPalettes,
                pluginSystemEnabled: settings.pluginSystemEnabled,
                disabledPlugins: settings.disabledPlugins,
                terminalColorOverrides: settings.terminalColorOverrides,
                terminalColorOverridesLight: settings.terminalColorOverridesLight
              }
            : undefined
        applyAtmosphere(atmosphere.id, appStoreActions.updateSettings, {
          ...(settings?.theme !== undefined ? { currentTheme: settings.theme } : {}),
          ...(terminalSettings ? { terminalSettings } : {})
        })
        return OK
      }
    })
  }

  return actions
}
