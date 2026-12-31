// mcpServers.searchRegistry: pinned read-only search against the Official MCP Registry.
import { McpServerSearchRegistry } from '../../../../shared/rpc-contract/mcp-servers-params'
import { searchOfficialMcpRegistry } from '../../../mcp-servers/mcp-registry-client'
import { defineMethod, notShared } from '../core'

export const MCP_SEARCH_REGISTRY_METHOD = defineMethod({
  name: 'mcpServers.searchRegistry',
  ...notShared('workspace'),
  params: McpServerSearchRegistry,
  handler: (params, context) => searchOfficialMcpRegistry(params, context.signal)
})
