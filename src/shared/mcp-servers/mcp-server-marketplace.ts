// Combined verified first-party MCP marketplace entries appended alongside the base catalog.
import { MCP_MARKETPLACE_APPS_ENTRIES } from './mcp-marketplace-entries-apps'
import { MCP_MARKETPLACE_DATA_ENTRIES } from './mcp-marketplace-entries-data'
import { MCP_MARKETPLACE_DEV_ENTRIES } from './mcp-marketplace-entries-dev'
import type { McpServerCatalogEntry } from './mcp-registry-types'

export const MCP_MARKETPLACE_ENTRIES: readonly McpServerCatalogEntry[] = [
  ...MCP_MARKETPLACE_DEV_ENTRIES,
  ...MCP_MARKETPLACE_DATA_ENTRIES,
  ...MCP_MARKETPLACE_APPS_ENTRIES
]
