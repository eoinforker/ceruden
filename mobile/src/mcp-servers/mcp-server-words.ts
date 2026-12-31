// How an MCP server reads on the phone: its address cut to what a row has room for, and the agents
// and workspaces it's on for, in the mocks' words.
import { formatAgentTypeLabel } from '../../../src/shared/agent-status/presentation/agent-type-label'
import { botToolSubtitle, botToolTitle } from '../../../src/shared/bots/bot-tool-labels'
import { MCP_FILE_AGENTS, type McpFileAgent } from '../../../src/shared/mcp-servers/mcp-servers'
import {
  MCP_SERVER_CATALOG,
  mcpCatalogEntryMatchesServer,
  type McpServerCatalogEntry
} from '../../../src/shared/mcp-servers/mcp-server-catalog'
import type { Translate } from '../i18n/mobile-i18n'
import type { PhoneMcpServer, PhoneMcpWorkspaces } from './mcp-server-operations'

export const MCP_AGENT_FILES: Record<McpFileAgent, string> = {
  grok: '~/.grok/config.toml',
  cursor: '~/.cursor/mcp.json',
  droid: '~/.factory/mcp.json',
  antigravity: '~/.gemini/config/mcp_config.json',
  gemini: '~/.gemini/settings.json'
}

export const isMcpFileAgent = (agent: string): agent is McpFileAgent =>
  MCP_FILE_AGENTS.some((fileAgent) => fileAgent === agent)

const AGENT_NAMES: Partial<Record<string, string>> = { claude: 'Claude Code', gemini: 'Gemini CLI' }

/** An agent as the bots and the mocks name it: "Claude Code", "GitHub Copilot". */
export const mcpAgentName = (agent: string): string =>
  AGENT_NAMES[agent] ?? formatAgentTypeLabel(agent)

export const ALL_MCP_WORKSPACES: PhoneMcpWorkspaces = { later: true, on: [], off: [] }

function listOf(names: readonly string[], intlLocale: string): string {
  return new Intl.ListFormat(intlLocale, { type: 'unit', style: 'short' }).format(names)
}

/** `mcp.linear.app` on a row, `mcp.linear.app/mcp` under a page's title; a command as `npx server-postgres`. */
export function mcpServerAddress(
  server: Pick<PhoneMcpServer, 'detail' | 'transport'>,
  withPath: boolean
): string {
  if (server.transport === 'command') {
    const program = server.detail.split(/\s+/)[0] ?? ''
    const runs = botToolSubtitle({ detail: server.detail, remote: false })
    return runs === program ? program : `${program} ${runs}`
  }
  if (!withPath) {
    return botToolSubtitle({ detail: server.detail, remote: true })
  }
  try {
    const url = new URL(server.detail)
    return `${url.host}${url.pathname.replace(/\/$/, '')}`
  } catch {
    return server.detail
  }
}

/** The catalog's entry for a server added from it, matched by transport and address or package. */
export function mcpCatalogEntryOf(
  server: Pick<PhoneMcpServer, 'name' | 'detail'> & { transport?: PhoneMcpServer['transport'] }
): McpServerCatalogEntry | undefined {
  return MCP_SERVER_CATALOG.find((entry) => mcpCatalogEntryMatchesServer(entry, server))
}

/** "Linear" for a catalog app, else the server's own name with its first letter raised. */
export const mcpServerTitle = (
  server: Pick<PhoneMcpServer, 'name' | 'detail'> & { transport?: PhoneMcpServer['transport'] }
): string => mcpCatalogEntryOf(server)?.name ?? botToolTitle(server.name)

/** Formats a curated Local CLI entry as an `mcpServers` JSON block so argv stays unambiguous. */
export function commandPresetJsonSource(entry: McpServerCatalogEntry): string {
  const command = entry.command!
  const envKeys = command.envKeys ?? []
  return JSON.stringify(
    {
      mcpServers: {
        [entry.id]: {
          command: command.command,
          args: [...command.args],
          ...(envKeys.length > 0
            ? { env: Object.fromEntries(envKeys.map((key) => [key, ''])) }
            : {})
        }
      }
    },
    null,
    2
  )
}

function asPlainObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function firstBlankEnvKey(entry: unknown): string | null {
  const env = asPlainObject(asPlainObject(entry)?.env)
  if (!env) {
    return null
  }
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string' && value.trim() === '') {
      return key
    }
  }
  return null
}

/** Returns the first env var name left blank inside a pasted JSON MCP config, or null. */
export function findEmptyEnvKeyInJson(source: string): string | null {
  const text = source.trim()
  if (!text.startsWith('{') && !/^"[^"\\]*"\s*:/.test(text)) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text.startsWith('"') ? `{${text}}` : text)
  } catch {
    return null
  }
  const root = asPlainObject(parsed)
  if (!root) {
    return null
  }
  const block = asPlainObject(root.mcpServers ?? root.servers)
  if (block) {
    return Object.values(block).map(firstBlankEnvKey).find(Boolean) ?? null
  }
  return firstBlankEnvKey(root) ?? Object.values(root).map(firstBlankEnvKey).find(Boolean) ?? null
}

/** "All agents" or "6 of 9", over the host's installed agents; null until they're read. */
export function mcpAgentsValue(
  agentsOff: readonly string[],
  agents: readonly string[] | null,
  t: Translate
): string | null {
  const all = t('mcpServers.allAgents', 'All agents')
  if (agents === null) {
    return agentsOff.length === 0 ? all : null
  }
  const on = agents.filter((agent) => !agentsOff.includes(agent)).length
  return on === agents.length
    ? all
    : t('mcpServers.agentsOf', '{{on}} of {{total}}', { on, total: agents.length })
}

/** Every known workspace, including ones added later. */
export const isAllMcpWorkspaces = (
  workspaces: PhoneMcpWorkspaces,
  names?: ReadonlyMap<string, string> | null
): boolean =>
  workspaces.later &&
  (names ? workspaces.off.every((key) => !names.has(key)) : workspaces.off.length === 0)

export const isMcpWorkspaceOn = (workspaces: PhoneMcpWorkspaces, key: string): boolean =>
  workspaces.on.includes(key) || (workspaces.later && !workspaces.off.includes(key))

/** "All", "All but ceruden-docs", "ceruden" or "None"; `names` maps known workspace keys to names (null while loading). */
export function mcpWorkspacesValue(
  workspaces: PhoneMcpWorkspaces,
  names: ReadonlyMap<string, string> | null,
  t: Translate,
  intlLocale: string
): string {
  if (names === null) {
    if (workspaces.later) {
      return workspaces.off.length === 0
        ? t('mcpServers.workspacesAll', 'All')
        : t('mcpServers.workspacesAllButCount', 'All but {{count}}', {
            count: workspaces.off.length
          })
    }
    return workspaces.on.length === 0
      ? t('mcpServers.workspacesNone', 'None')
      : t('mcpServers.workspacesCount', '{{count}} workspaces', {
          count: workspaces.on.length,
          defaultValue_one: '{{count}} workspace'
        })
  }
  // Filter against known workspaces so deleted workspace UUIDs never leak into row subtitles.
  const known = (keys: readonly string[]) => keys.filter((key) => names.has(key))
  // Past two names a row's value would crowd its label out, so it counts them instead.
  const named = (keys: readonly string[]) =>
    keys.length > 2
      ? t('mcpServers.workspacesCount', '{{count}} workspaces', { count: keys.length })
      : listOf(
          keys.map((key) => names.get(key) ?? ''),
          intlLocale
        )
  if (workspaces.later) {
    const off = known(workspaces.off)
    return off.length === 0
      ? t('mcpServers.workspacesAll', 'All')
      : off.length > 2
        ? t('mcpServers.workspacesAllButCount', 'All but {{count}}', { count: off.length })
        : t('mcpServers.workspacesAllBut', 'All but {{names}}', { names: named(off) })
  }
  const on = known(workspaces.on)
  return on.length === 0 ? t('mcpServers.workspacesNone', 'None') : named(on)
}

/**
 * Ticks or unticks one workspace. From All, a tick picks only that one; otherwise the choice for
 * workspaces added later stays as it was.
 */
export function toggleMcpWorkspace(
  workspaces: PhoneMcpWorkspaces,
  key: string,
  names?: ReadonlyMap<string, string> | null
): PhoneMcpWorkspaces {
  if (isAllMcpWorkspaces(workspaces, names)) {
    return { later: false, on: [key], off: [] }
  }
  const on = isMcpWorkspaceOn(workspaces, key)
  const rest = {
    later: workspaces.later,
    on: workspaces.on.filter((other) => other !== key),
    off: workspaces.off.filter((other) => other !== key)
  }
  if (workspaces.later) {
    return on ? { ...rest, off: [...rest.off, key] } : rest
  }
  return on ? rest : { ...rest, on: [...rest.on, key] }
}

/**
 * "Workspaces added later" flipped: known workspaces keep their current on/off state written out.
 */
export function setMcpWorkspacesLater(
  workspaces: PhoneMcpWorkspaces,
  known: readonly string[],
  later: boolean
): PhoneMcpWorkspaces {
  const on = known.filter((key) => isMcpWorkspaceOn(workspaces, key))
  const off = known.filter((key) => !isMcpWorkspaceOn(workspaces, key))
  return later ? { later: true, on: [], off } : { later: false, on, off: [] }
}
