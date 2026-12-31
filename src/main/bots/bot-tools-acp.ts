// An ACP agent's bot tools reach it as the `mcpServers` of the session it opens or reopens, sent over
// stdin, so they need no folder trust or config file, and a session started anywhere else never sees them.
import type { McpServer } from '../acp/generated/acp-protocol.generated'
import { acpMcpServer, withAbsoluteMcpCommands } from '../acp/launch/acp-mcp-server'
import { wrapAntigravityAcpMcpServers } from '../antigravity/antigravity-acp-mcp-servers'
import type { SessionMcpTools } from '../mcp-servers/session-mcp-tools'
import { mcpServerSetKey } from '../mcp-servers/mcp-server-set-key'

export function acpBotMcpServers(tools: SessionMcpTools): McpServer[] {
  return tools.servers.map(acpMcpServer)
}

/** A launch's servers: Ceruden's (none when its tools are off) beside the agent's own, Ceruden's winning
 *  a shared name. `toolsKey` keys only Ceruden's; none when the agent's own couldn't be read (`ownRead`
 *  false: their names decide which of Ceruden's it gets), so no launch compares an unknown set. */
export async function acpLaunchServers(
  tools: SessionMcpTools,
  own: readonly McpServer[],
  toolsOff: unknown,
  ownRead: boolean,
  launchContext?: {
    agent: string
    dataDirectory: string
    /** `AcpLaunchSpec.absoluteMcpCommands`: the child environment and session folder each stdio
     *  command is resolved from. */
    absoluteCommandsIn?: { env: Readonly<Record<string, string>>; cwd: string }
  }
): Promise<{ mcpServers: McpServer[]; cerudenMcpServerNames: string[]; toolsKey?: string }> {
  const rawCeruden = toolsOff ? [] : acpBotMcpServers(tools)
  const ceruden = launchContext
    ? await wrapAntigravityAcpMcpServers(
        launchContext.agent,
        rawCeruden,
        launchContext.dataDirectory,
        {
          botId: tools.botId
        }
      )
    : rawCeruden
  const cerudenNames = new Set(rawCeruden.map((bot) => bot.name))
  const ownKept = own.filter((one) => !cerudenNames.has(one.name))
  const absolute = launchContext?.absoluteCommandsIn
  const deliveredCeruden = absolute
    ? await withAbsoluteMcpCommands(ceruden, absolute.env, absolute.cwd)
    : ceruden
  const deliveredOwn = absolute
    ? await withAbsoluteMcpCommands(ownKept, absolute.env, absolute.cwd)
    : ownKept
  const mcpServers = [...deliveredCeruden, ...deliveredOwn]
  // The names as stored, so a PATH change alone never reads as different tools.
  return {
    mcpServers,
    cerudenMcpServerNames: deliveredCeruden.map((server) => server.name),
    ...(ownRead ? { toolsKey: await mcpServerSetKey(ceruden) } : {})
  }
}
