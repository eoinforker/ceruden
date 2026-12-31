// Rejects pasted command MCP servers with blank environment variable values before saving.
import type { BotToolServer } from '../../../../shared/bot-tools'
import { mcpServersOfPaste } from '../../../mcp-servers/mcp-server-paste'

export function readValidatedMcpPaste(source: string, name?: string): BotToolServer[] {
  const servers = mcpServersOfPaste(source, name)
  for (const server of servers) {
    if (!('command' in server) || !server.env) {
      continue
    }
    const blank = Object.entries(server.env).find(([, value]) => value.trim() === '')
    if (blank) {
      throw new Error(`Enter a value for ${blank[0]}, or remove it before adding this server.`)
    }
  }
  return servers
}
