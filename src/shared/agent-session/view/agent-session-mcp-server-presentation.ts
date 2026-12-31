import type {
  AgentSessionMcpServer,
  AgentSessionMcpSignIn
} from '../options/protocol/agent-session-mcp'
import type { AgentSessionMcpFailure } from './use-agent-session-mcp-panel'

export type AgentSessionMcpServerGroup = {
  /** null for an agent that reports no source; its servers show without a heading. */
  source: string | null
  servers: AgentSessionMcpServer[]
}

/** Servers Ceruden added from the host's list (`withCerudenMcpSource` on the host). */
export const CERUDEN_MCP_SOURCE = 'ceruden'

/** Ceruden's group comes first; the others keep the order the agent listed their first server in. */
export function groupAgentSessionMcpServers(
  servers: readonly AgentSessionMcpServer[]
): AgentSessionMcpServerGroup[] {
  const groups = new Map<string | null, AgentSessionMcpServerGroup>()
  for (const server of servers) {
    const group = groups.get(server.source)
    if (group) {
      group.servers.push(server)
    } else {
      groups.set(server.source, { source: server.source, servers: [server] })
    }
  }
  const ceruden = groups.get(CERUDEN_MCP_SOURCE)
  return ceruden
    ? [ceruden, ...[...groups.values()].filter((group) => group !== ceruden)]
    : [...groups.values()]
}

/** The status a row's dot and the tray's counts show: one Ceruden removed is neither failing nor
 *  waiting for a sign-in, only gone after the next message. */
export function agentSessionMcpShownStatus(
  server: AgentSessionMcpServer
): AgentSessionMcpServer['status'] {
  return server.cerudenChange === 'removed' ? 'not-started' : server.status
}

const CLAUDE_AI_PREFIX = 'claude.ai '

/** claude.ai connectors already sit under a claude.ai heading. */
export function agentSessionMcpServerDisplayName(server: AgentSessionMcpServer): string {
  return server.source === 'claudeai' &&
    server.name.startsWith(CLAUDE_AI_PREFIX) &&
    server.name.length > CLAUDE_AI_PREFIX.length
    ? server.name.slice(CLAUDE_AI_PREFIX.length)
    : server.name
}

export type AgentSessionMcpRowFailure =
  | { kind: 'signInUnfinished' }
  /** A reconnect left it failing for the reason its status line already gives. */
  | { kind: 'stillFailing' }
  | { kind: 'message'; message: string | null }

/** What a row shows for its last refused action, if anything. */
export function agentSessionMcpRowFailure(
  server: AgentSessionMcpServer,
  failure: AgentSessionMcpFailure | null,
  signIn: AgentSessionMcpSignIn | null
): AgentSessionMcpRowFailure | null {
  if (failure?.server !== server.name) {
    return null
  }
  // The provider refuses a reconnect until its own site finishes the sign-in.
  if (signIn?.server === server.name && signIn.finish === 'external') {
    return { kind: 'signInUnfinished' }
  }
  if (failure.stillFailing) {
    // A server that recovered since says nothing; one failing for a new reason shows it.
    if (agentSessionMcpShownStatus(server) !== 'failed') {
      return null
    }
    if (failure.message === null || failure.message === server.error) {
      return { kind: 'stillFailing' }
    }
  }
  // The status line already says why the server failed.
  return failure.message !== null && failure.message === server.error
    ? null
    : { kind: 'message', message: failure.message }
}

/** The ids of an at-rest chat's Ceruden servers its client can check before the agent starts, as
 *  one key (empty when there are none). */
export function uncheckedCerudenMcpServerIds(servers: readonly AgentSessionMcpServer[]): string {
  return servers
    .flatMap((server) =>
      server.ceruden && server.status === 'not-started' ? [server.ceruden.id] : []
    )
    .sort()
    .join(',')
}

/** Names one problems check, so cancelling it leaves the window's other checks running. */
export function newMcpProblemsRequestId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
}

/** Ceruden's check of its host list (`mcpServers.problems`, by server id) on an at-rest chat's rows.
 *  The check signs in as Claude Code or Codex, so only their chats take its sign-in verdict. */
export function withCerudenMcpProblems(
  servers: readonly AgentSessionMcpServer[],
  problems: Readonly<Record<string, { kind: 'sign-in' | 'failed' | 'unconfirmed' }>>,
  agent: string
): readonly AgentSessionMcpServer[] {
  if (Object.keys(problems).length === 0) {
    return servers
  }
  return servers.map((server) => {
    const problem = server.ceruden && server.status === 'not-started' && problems[server.ceruden.id]
    // Ceruden's own sign-in state is the truth for a server it signs in to, as in its settings.
    const notTheirs = server.ceruden?.signsIn || (agent !== 'claude' && agent !== 'codex')
    return !problem || problem.kind === 'unconfirmed' || (problem.kind === 'sign-in' && notTheirs)
      ? server
      : { ...server, status: problem.kind === 'sign-in' ? 'needs-auth' : 'failed' }
  })
}
