import { useEffect, useState } from 'react'
import {
  mcpCatalogServer,
  mcpCatalogLine
} from '@/components/settings/mcp-servers/McpServersCatalog'
import { mcpServerNeedsSignIn } from '@/components/settings/mcp-servers/mcp-server-words'
import { useMcpServers } from '@/components/settings/mcp-servers/use-mcp-servers'
import { useTranslate } from '@/i18n/use-translate'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getRepoExecutionHostId,
  LOCAL_EXECUTION_HOST_ID
} from '../../../../shared/execution-host/execution-host'
import { MCP_SERVER_CATALOG } from '../../../../shared/mcp-servers/mcp-server-catalog'
import type { RuntimeClientTarget } from '../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { Repo } from '../../../../shared/repository/repo-types'

export const THIS_COMPUTER: RuntimeClientTarget = { kind: 'local' }

const SHOWN_TOOLS = 9
const POPULAR = [
  'github',
  'linear',
  'notion',
  'sentry',
  'vercel',
  'stripe',
  'supabase',
  'cloudflare',
  'atlassian',
  'posthog',
  'netlify',
  'neon'
]

export type OnboardingTool = {
  id: string
  name: string
  line: string
  /** Absent for GitHub, which the `gh` command signs in to. */
  url?: string
  server?: McpServerView
  state: 'available' | 'needs-sign-in' | 'connected'
  /** The project's own files already mention it. */
  used: boolean
}

/** The tools worth connecting first: what the project already uses, then what most people do. */
export function useOnboardingTools(project: Repo | null): {
  tools: OnboardingTool[]
  servers: readonly McpServerView[]
  /** Something added here is ready for agents to use. */
  connected: boolean
  /** True when at least one tool (GitHub or MCP server) is connected. */
  hasConnectedTool: boolean
} {
  const t = useTranslate()
  const { list } = useMcpServers(THIS_COMPUTER)
  const servers = list?.servers ?? []
  const signedInToGitHub = useAppStoreKey(
    'preflightStatus',
    (status) => status?.gh.authenticated === true
  )
  useEffect(() => void appStoreActions.refreshPreflightStatus(), [])
  const folder =
    project && getRepoExecutionHostId(project) === LOCAL_EXECUTION_HOST_ID ? project.path : null
  const [read, setRead] = useState<{ folder: string; ids: readonly string[] } | null>(null)
  useEffect(() => {
    if (!folder) {
      return
    }
    let live = true
    void window.api.onboarding.findProjectTools(folder).then(
      (ids) => (live ? setRead({ folder, ids }) : undefined),
      () => undefined
    )
    return () => {
      live = false
    }
  }, [folder])
  const used = read && read.folder === folder ? read.ids : []
  const tools = [...new Set([...used, ...POPULAR])]
    .slice(0, SHOWN_TOOLS)
    .flatMap((id): OnboardingTool[] => {
      const entry = MCP_SERVER_CATALOG.find((candidate) => candidate.id === id)
      if (!entry) {
        return []
      }
      const base = {
        id,
        name: entry.name,
        line: mcpCatalogLine(entry, t),
        used: used.includes(id)
      }
      if (id === 'github') {
        return [{ ...base, state: signedInToGitHub ? 'connected' : 'available' }]
      }
      const server = mcpCatalogServer(entry, servers)
      return [
        {
          ...base,
          url: entry.url,
          server,
          state: !server
            ? 'available'
            : mcpServerNeedsSignIn(server)
              ? 'needs-sign-in'
              : 'connected'
        }
      ]
    })
  const connected = servers.some((server) => !mcpServerNeedsSignIn(server))
  const hasConnectedTool = connected || tools.some((tool) => tool.state === 'connected')
  return { tools, servers, connected, hasConnectedTool }
}
