// The servers "Add an MCP server" lists on desktop and phone: the vendors' MCP apps bots use, plus
// the two that bots reach through Ceruden's own connectors instead (GitHub, Linear), followed by
// curated first-party marketplace entries kept apart from BOT_MCP_APPS.
import { BOT_MCP_APPS, botMcpAppUrlPlace, type BotMcpApp } from '../bots/bot-mcp-apps'
import {
  MCP_SERVER_CATALOG_CATEGORIES,
  type McpServerCatalogCategory,
  type McpServerCatalogEntry,
  type McpServerTrustTier
} from './mcp-registry-types'
import { MCP_MARKETPLACE_ENTRIES } from './mcp-server-marketplace'

export {
  MCP_SERVER_CATALOG_CATEGORIES,
  type McpServerCatalogCategory,
  type McpServerCatalogEntry,
  type McpServerTrustTier
}

const GITHUB: McpServerCatalogEntry = {
  id: 'github',
  name: 'GitHub',
  line: 'Issues, pull requests and code search',
  url: 'https://api.githubcopilot.com/mcp/',
  signIn: 'none',
  headers: [{ key: 'Authorization', value: 'Bearer ' }],
  category: 'coding'
}

const LINEAR: McpServerCatalogEntry = {
  id: 'linear',
  name: 'Linear',
  line: 'Read and update issues and projects',
  url: 'https://mcp.linear.app/mcp',
  signIn: 'browser',
  category: 'docs'
}

// The bots' finer categories past the named ones here (mail, sales) read as More.
const categoryOf = (category: BotMcpApp['category']): McpServerCatalogCategory =>
  MCP_SERVER_CATALOG_CATEGORIES.find((named) => named === category) ?? 'more'

function catalogEntry({ category, composio: _composio, ...app }: BotMcpApp): McpServerCatalogEntry {
  return { ...app, category: categoryOf(category) }
}

const BASE_MCP_SERVER_CATALOG: readonly McpServerCatalogEntry[] = [
  GITHUB,
  ...BOT_MCP_APPS.map(catalogEntry).flatMap((entry) =>
    entry.id === 'atlassian' ? [LINEAR, entry] : [entry]
  )
]

function mergeCatalogEntries(
  base: readonly McpServerCatalogEntry[],
  extra: readonly McpServerCatalogEntry[]
): readonly McpServerCatalogEntry[] {
  const seen = new Set(base.map((entry) => entry.id))
  const merged = [...base]
  for (const entry of extra) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id)
      merged.push(entry)
    }
  }
  return merged
}

export const MCP_SERVER_CATALOG: readonly McpServerCatalogEntry[] = mergeCatalogEntries(
  BASE_MCP_SERVER_CATALOG,
  MCP_MARKETPLACE_ENTRIES
)

/** Normalizes a reverse-DNS registry name's trailing slug into a bot-tool server name base. */
export function registryServerSlug(rawName: string): string {
  return rawName
    .slice(rawName.indexOf('/') + 1)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+|-+$/g, '')
    .slice(0, 48)
}

/** Canonicalizes an HTTP(S) URL: lowercased host, default port stripped, trailing slashes trimmed. */
export function normalizeMcpServerUrl(raw: string): string {
  const trimmed = raw.trim()
  try {
    const parsed = new URL(trimmed)
    parsed.pathname = parsed.pathname.replace(/\/+$/, '') || '/'
    return parsed.pathname === '/' && !parsed.search && !parsed.hash
      ? parsed.origin
      : parsed.href.replace(/\/+(?=[?#]|$)/, '')
  } catch {
    return trimmed.replace(/\/+$/, '')
  }
}

/** True for an HTTPS URL without embedded userinfo. */
export function isSafeHttpsUrl(raw: string | undefined): raw is string {
  if (!raw) {
    return false
  }
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'https:' && parsed.username === '' && parsed.password === ''
  } catch {
    return false
  }
}

/** Returns the lowercased host (plus non-default port) of a URL, or null when unparseable. */
export function safeUrlHostname(raw: string | undefined): string | null {
  if (!raw) {
    return null
  }
  try {
    return new URL(raw).host.toLowerCase() || null
  } catch {
    return null
  }
}

function stripPackageVersion(token: string, command: string): string {
  if (command === 'npx') {
    const at = token.indexOf('@', token.startsWith('@') ? 1 : 0)
    return at > 0 ? token.slice(0, at) : token
  }
  if (command === 'uvx') {
    return token.replace(/==.+$/, '')
  }
  return token
}

/** True when a command server's `detail` runs `command` with `identifier` (ignoring version suffix). */
export function mcpCommandPackageMatches(
  detail: string,
  command: string,
  identifier: string
): boolean {
  const tokens = detail.trim().split(/\s+/).filter(Boolean)
  if (tokens.length < 2 || tokens[0] !== command) {
    return false
  }
  const pkgToken = tokens
    .slice(1)
    .find((token) => (command === 'npx' ? token !== '-y' && token !== '--yes' : true))
  if (!pkgToken) {
    return false
  }
  const actual = stripPackageVersion(pkgToken, command)
  return command === 'uvx'
    ? actual.toLowerCase().replace(/[-_.]+/g, '-') ===
        identifier.toLowerCase().replace(/[-_.]+/g, '-')
    : actual === identifier
}

/** Matches a catalog entry against an installed host server by transport, canonical URL, or package. */
export function mcpCatalogEntryMatchesServer(
  entry: McpServerCatalogEntry,
  server: { detail: string; transport?: 'http' | 'command' }
): boolean {
  const isCommand =
    server.transport === 'command' ||
    (server.transport === undefined && !/^https?:\/\//i.test(server.detail.trim()))
  if (entry.command && entry.url === undefined) {
    if (!isCommand) {
      return false
    }
    const pkg = entry.command.args.find(
      (arg) => arg !== '-y' && arg !== '--yes' && !arg.startsWith('-')
    )
    return pkg !== undefined
      ? mcpCommandPackageMatches(server.detail, entry.command.command, pkg)
      : server.detail.trim() === [entry.command.command, ...entry.command.args].join(' ')
  }
  if (isCommand || entry.url === undefined) {
    return false
  }
  const detailNormalized = normalizeMcpServerUrl(server.detail)
  if (entry.variable) {
    const template = { url: entry.url.replace(/\/+$/, ''), variable: entry.variable }
    return (
      botMcpAppUrlPlace(template, detailNormalized) !== null ||
      botMcpAppUrlPlace(template, server.detail.trim()) !== null
    )
  }
  return detailNormalized === normalizeMcpServerUrl(entry.url)
}
