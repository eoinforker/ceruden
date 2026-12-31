// The bot and server names behind a relayed call's ids, read only when the owner is asked about it.
import { readFile } from 'node:fs/promises'
import * as z from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { botToolsPath } from '../bot-tools-path'
import { readHostEntries } from '../../mcp-servers/mcp-host-list'
import type { ToolCallNames } from '../../agent-policy/agent-policy-service'
import type { RelayFolders } from './bot-tool-relay-grants'
import { toolGrantBotName } from './kept-tool-grants'

const NamedServers = lazyZodSchema(() =>
  z.object({ servers: z.array(z.object({ name: z.string(), credential: z.string().optional() })) })
)

async function botServerName(folder: string, credential: string): Promise<string | null> {
  const file = NamedServers.parse(JSON.parse(await readFile(botToolsPath(folder), 'utf8')))
  return file.servers.find((server) => server.credential === credential)?.name ?? null
}

async function hostServerName(folder: string, integration: string): Promise<string | null> {
  const found = (await readHostEntries(folder)).entries.find(
    ({ id, server }) => id === integration || ('url' in server && server.credential === integration)
  )
  return found?.server.name ?? null
}

export async function relayCallNames(
  owner: string,
  scope: keyof RelayFolders,
  folder: string,
  integration: string
): Promise<ToolCallNames> {
  const name = scope === 'host' ? hostServerName : botServerName
  return {
    agentName: toolGrantBotName(owner),
    integrationName: await name(folder, integration).catch(() => null)
  }
}
