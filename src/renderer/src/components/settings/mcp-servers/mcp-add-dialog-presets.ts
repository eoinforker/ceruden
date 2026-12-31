// Preset builders mapping catalog and Official MCP Registry selections into McpCustomServerStep props.
import { freeBotToolName, type BotToolServer } from '../../../../../shared/bot-tools'
import type {
  McpRegistryPackage,
  McpRegistryRemote,
  McpRegistryServer
} from '../../../../../shared/mcp-servers/mcp-registry-types'
import {
  registryServerSlug,
  safeUrlHostname,
  type McpServerCatalogEntry
} from '../../../../../shared/mcp-servers/mcp-server-catalog'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import type { McpCommandConfirmation } from './McpCustomServerStep'

export type McpCustomStepPreset = {
  kind: 'custom'
  key: string
  initial?: BotToolServer
  headerPrefixes?: Record<string, string>
  commandConfirmation?: McpCommandConfirmation
  fromRegistry?: boolean
}

export function safeRegistryServerName(rawName: string, servers: readonly McpServerView[]): string {
  return freeBotToolName(
    registryServerSlug(rawName) || 'mcp-server',
    new Set(servers.map((server) => server.name))
  )
}

/** Remote catalog entry prefilled with empty token headers (`Bearer ` prefix added on save). */
export function customRemoteStart(entry: McpServerCatalogEntry, url: string): McpCustomStepPreset {
  const headers = entry.headers ?? []
  return {
    kind: 'custom',
    key: `remote:${entry.id}`,
    initial: {
      name: entry.id,
      url,
      headers: Object.fromEntries(headers.map((row) => [row.key, '']))
    },
    headerPrefixes: Object.fromEntries(headers.map((row) => [row.key, row.value]))
  }
}

/** Local CLI catalog entry prefilled with a mandatory confirmation banner. */
export function customCommandStart(entry: McpServerCatalogEntry): McpCustomStepPreset | null {
  const command = entry.command
  if (!command) {
    return null
  }
  const envKeys = command.envKeys ?? []
  return {
    kind: 'custom',
    key: `command:${entry.id}`,
    initial: {
      name: entry.id,
      command: command.command,
      args: [...command.args],
      ...(envKeys.length > 0 ? { env: Object.fromEntries(envKeys.map((key) => [key, ''])) } : {})
    },
    commandConfirmation: {
      name: entry.name,
      command: command.command,
      args: command.args,
      envKeys,
      verified: entry.verified,
      docsUrl: entry.docsUrl
    }
  }
}

export function customRegistryRemoteStart(
  entry: McpRegistryServer,
  remote: McpRegistryRemote,
  serverName: string
): McpCustomStepPreset {
  const requiredHeaders = (remote.headers ?? []).filter((header) => header.required)
  return {
    kind: 'custom',
    key: `reg-remote:${entry.name}`,
    fromRegistry: true,
    initial: {
      name: serverName,
      url: remote.url,
      headers: Object.fromEntries(requiredHeaders.map((header) => [header.name, '']))
    },
    headerPrefixes: Object.fromEntries(
      requiredHeaders
        .filter((header) => header.name.toLowerCase() === 'authorization')
        .map((header) => [header.name, 'Bearer '])
    )
  }
}

export function customRegistryPackageStart(
  entry: McpRegistryServer,
  pkg: McpRegistryPackage,
  serverName: string
): McpCustomStepPreset {
  const remoteHost = safeUrlHostname(entry.remotes[0]?.url) ?? undefined
  return {
    kind: 'custom',
    key: `reg-pkg:${entry.name}`,
    fromRegistry: true,
    initial: {
      name: serverName,
      command: pkg.command,
      args: [...pkg.args],
      ...(pkg.envKeys.length > 0
        ? { env: Object.fromEntries(pkg.envKeys.map((key) => [key, ''])) }
        : {})
    },
    commandConfirmation: {
      name: entry.title,
      registryName: entry.name,
      ...(remoteHost ? { remoteHost } : {}),
      command: pkg.command,
      args: pkg.args,
      envKeys: pkg.envKeys,
      packageSource: {
        registryType: pkg.registryType,
        identifier: pkg.identifier,
        version: pkg.version
      },
      verified: entry.verified,
      docsUrl: entry.websiteUrl ?? entry.repositoryUrl
    }
  }
}
