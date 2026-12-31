// The `@` list's Projects and Integrations: other projects on the chat's computer, and the MCP
// servers Ceruden gives this chat's agent there.
import { useEffect, useMemo, useState } from 'react'
import { BotToolLogo } from '@/components/bots/apps/BotToolAppRow'
import { ProjectFolder } from '@/components/repo/ProjectFolder'
import { mcpServerTitle } from '@/components/settings/mcp-servers/mcp-server-words'
import { isMcpWorkspaceOn } from '@/components/settings/mcp-servers/mcp-server-workspace-choice'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useAppStoreFieldsWhen, useAppStoreKeyWhen } from '@/store/use-app-store-keys'
import { useUserManagedRepos } from '@/store/repos/user-managed-repos'
import { chatWorkspaceByTabId } from '@/lib/agent-session/tab-identity/structured-chat-tab-index'
import { getExecutionHostIdForWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { readMcpServerList } from '@/runtime/mcp-servers/mcp-servers-client'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/rpc/targets/runtime-client-target'
import {
  getRepoExecutionHostIdOrDefault,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import {
  normalizeMcpAgentId,
  type McpServer
} from '../../../../../../shared/mcp-servers/mcp-servers'
import { formatNativeChatFileReference } from '../../../../../../shared/native-chat/input/composer/agent-image-paste'
import { rankNativeChatRoomMembers } from '../../../../../../shared/native-chat/input/native-chat-room-mentions'
import { normalizeWorkspaceSessionKeyToWorkspaceId } from '../../../../../../shared/workspace/identity/workspace-scope'
import { getRepoIdFromWorktreeId } from '../../../../../../shared/worktree/id'
import type { NativeChatRoomMention } from '../native-chat-composer-types'

/** One `@` row that isn't a file or a bot, and what picking it writes. */
export type NativeChatMentionPlace = NativeChatRoomMention & { key: string; token: string }

export type NativeChatMentionPlaces = {
  projects: readonly NativeChatMentionPlace[]
  integrations: readonly NativeChatMentionPlace[]
  /** The typed text starts one's name, which beats the scattered letters files match on. */
  lead: boolean
}

export const NO_MENTION_PLACES: NativeChatMentionPlaces = {
  projects: [],
  integrations: [],
  lead: false
}
const NO_SERVERS: readonly McpServer[] = []
const ROWS_PER_GROUP = 4

/** The groups after the first `members` of the `@` list's `total` options, in the order listed. */
export function nativeChatMentionGroups(
  places: NativeChatMentionPlaces | undefined,
  members: number,
  total: number
) {
  const { projects, integrations, lead } = places ?? NO_MENTION_PLACES
  const files = total - members - projects.length - integrations.length
  const placed = [
    { kind: 'projects' as const, count: projects.length },
    { kind: 'integrations' as const, count: integrations.length }
  ]
  const filed = { kind: 'files' as const, count: files }
  let from = members
  const groups = (lead ? [...placed, filed] : [filed, ...placed]).map(({ kind, count }) => {
    const group = { kind, from, to: from + count }
    from = group.to
    return group
  })
  return { files, groups: groups.filter((group) => group.to > group.from) }
}

/** Names only: a path or address that merely contains the query would crowd out files. */
function matching(places: readonly NativeChatMentionPlace[], query: string) {
  const byKey = new Map(places.map((place) => [place.key, place]))
  const matches = rankNativeChatRoomMembers(
    places.map(({ name, key }) => ({ name, key })),
    query
  ).matches.slice(0, ROWS_PER_GROUP)
  return {
    rows: matches.flatMap((match) => byKey.get(match.value) ?? []),
    // Tiers 1 and 2: the whole name, or its start.
    starts: matches.some((match) => match.tier === 1 || match.tier === 2)
  }
}

function useHostMcpServers(hostId: ExecutionHostId | null): readonly McpServer[] {
  const [read, setRead] = useState<{ hostId: ExecutionHostId; servers: readonly McpServer[] }>()
  useEffect(() => {
    // An SSH computer has no list of its own.
    const target = ipcOrRuntimeTargetForHostId(hostId)
    if (!hostId || !target) {
      return
    }
    let live = true
    readMcpServerList(target).then(
      ({ servers }) => live && setRead({ hostId, servers }),
      () => undefined
    )
    return () => {
      live = false
    }
  }, [hostId])
  return read && read.hostId === hostId ? read.servers : NO_SERVERS
}

/** `query` is null while no `@` token is open. */
export function useNativeChatMentionPlaces(args: {
  query: string | null
  agent?: string
  terminalTabId: string
  structuredWorktreeId?: string
}): NativeChatMentionPlaces {
  const { query, agent, terminalTabId, structuredWorktreeId } = args
  const open = query !== null
  const worktreeId = useAppStoreKeyWhen(
    open,
    'tabsByWorktree',
    (tabs) => structuredWorktreeId ?? chatWorkspaceByTabId(tabs, terminalTabId),
    null
  )
  const hostId = useAppStoreFieldsWhen(
    worktreeId !== null,
    workspaceOwnerKeys,
    (state) => getExecutionHostIdForWorktree(state, worktreeId),
    null
  )
  const repos = useUserManagedRepos()
  const servers = useHostMcpServers(hostId)
  return useMemo(() => {
    if (query === null || !worktreeId || !hostId) {
      return NO_MENTION_PLACES
    }
    const repoId = getRepoIdFromWorktreeId(worktreeId)
    const workspaceKey = worktreeId.includes('::')
      ? repoId
      : normalizeWorkspaceSessionKeyToWorkspaceId(worktreeId)
    const projects = repos
      .filter(
        (repo) => repo.id !== repoId && getRepoExecutionHostIdOrDefault(repo, hostId) === hostId
      )
      .map((repo): NativeChatMentionPlace => ({
        key: `project:${repo.id}`,
        name: repo.displayName,
        note: repo.path,
        icon: <ProjectFolder repo={repo} className="size-4.5" />,
        token: formatNativeChatFileReference(`${repo.path.replace(/[\\/]+$/, '')}/`)
      }))
    const integrations = agent
      ? servers
          .filter(
            (server) =>
              !server.agentsOff.includes(normalizeMcpAgentId(agent)) &&
              isMcpWorkspaceOn(server.workspaces, workspaceKey)
          )
          .map((server): NativeChatMentionPlace => ({
            key: `integration:${server.id}`,
            name: mcpServerTitle(server.name),
            icon: <BotToolLogo name={server.name} detail={server.detail} size="sm" />,
            // The server's own name, which is what the agent's tools are called by.
            token: `@${server.name}`
          }))
      : []
    const project = matching(projects, query)
    const integration = matching(integrations, query)
    return {
      projects: project.rows,
      integrations: integration.rows,
      lead: project.starts || integration.starts
    }
  }, [agent, hostId, query, repos, servers, worktreeId])
}
