// Shared types for the expanded MCP marketplace catalog and Official MCP Registry search results.
import type { BotMcpApp } from '../bots/bot-mcp-apps'

export type McpServerCatalogCategory =
  | 'coding'
  | 'design'
  | 'database'
  | 'cloud'
  | 'monitoring'
  | 'browser'
  | 'search'
  | 'docs'
  | 'chat'
  | 'more'

export const MCP_SERVER_CATALOG_CATEGORIES: readonly McpServerCatalogCategory[] = [
  'coding',
  'design',
  'database',
  'cloud',
  'monitoring',
  'browser',
  'search',
  'docs',
  'chat',
  'more'
]

export type McpServerTrustTier = 'official' | 'community'

/** Local stdio server specification passed strictly as argv (no shell interpretation). */
export type McpServerCatalogCommand = {
  command: string
  args: readonly string[]
  /** Environment variable names prefilled as empty rows when reviewing in Custom server. */
  envKeys?: readonly string[]
}

/**
 * A server listed in "Add an MCP server". With `headers`, the server takes a token and opens Custom
 * server prefilled. With `command`, it runs a local stdio server and always requires confirmation.
 */
export type McpServerCatalogEntry = Omit<BotMcpApp, 'category' | 'composio' | 'url'> & {
  category: McpServerCatalogCategory
  /** Remote HTTPS endpoint; optional when `command` is set. */
  url?: string
  headers?: readonly { key: string; value: string }[]
  command?: McpServerCatalogCommand
  verified?: McpServerTrustTier
  docsUrl?: string
  keywords?: readonly string[]
}

export type McpRegistryRemoteHeader = {
  name: string
  required: boolean
  secret: boolean
}

export type McpRegistryRemote = {
  type: 'streamable-http'
  url: string
  headers?: readonly McpRegistryRemoteHeader[]
}

export type McpRegistryPackage = {
  registryType: 'npm' | 'pypi'
  identifier: string
  version: string
  command: string
  args: readonly string[]
  envKeys: readonly string[]
}

export type McpRegistryServer = {
  /** Reverse-DNS registry name, e.g. `com.figma.mcp/mcp`. */
  name: string
  title: string
  description: string
  version: string
  verified: McpServerTrustTier
  websiteUrl?: string
  repositoryUrl?: string
  remotes: readonly McpRegistryRemote[]
  packages: readonly McpRegistryPackage[]
}

export type McpRegistrySearchParams = {
  search?: string
  limit?: number
  cursor?: string
}

export type McpRegistrySearchResult = {
  servers: McpRegistryServer[]
  nextCursor?: string
  /** True when the connected host does not expose `mcpServers.searchRegistry`. */
  unsupported?: true
}
