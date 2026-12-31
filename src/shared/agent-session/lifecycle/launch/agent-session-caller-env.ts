/** Injected session identity resolves the orchestration caller without guessing a terminal. Valid only on the same host/user: refuse claims across SSH, pairing or WSL, and omit it from SSH passthrough. */
import { CERUDEN_SESSION_ADDRESS_PREFIX } from '../../identity/ceruden-session-address-prefix'
import { isStructuredWorkerHandle } from '../../../orchestration/workers/structured-worker-handle'
import { CERUDEN_STRUCTURED_SESSION_ENV } from '../../../agent-launch/environment/structured-session-marker'
import {
  RUNTIME_SOURCE_ID_ENV,
  RUNTIME_SOURCE_INCARNATION_ENV,
  RUNTIME_SOURCE_PROFILE_PATH_ENV
} from '../../../remote-runtime/host-catalog/runtime-source-env'

export const CERUDEN_AGENT_SESSION_ID_ENV = 'CERUDEN_AGENT_SESSION_ID'

/** The reservation token distinguishes its live child from a process that reused the PID. */
export const CERUDEN_AGENT_SESSION_SPAWN_TOKEN_ENV = 'CERUDEN_AGENT_SESSION_SPAWN_TOKEN'

/** Set per session by a tool process several chats share, which can't carry any one chat's identity:
 *  Ceruden's CLI trades it with this host for that session's identity once per command. */
export const CERUDEN_AGENT_SESSION_TOOL_TOKEN_ENV = 'CERUDEN_AGENT_SESSION_TOOL_TOKEN'

/** Set on a shared ACP server process whose tools read their per-session token from disk. */
export const CERUDEN_SHARED_TOOL_PROCESS_PROVIDER_ENV = 'CERUDEN_SHARED_TOOL_PROCESS_PROVIDER'

/** Set on an ACP agent process whose synced host MCP bridges are delivered at session open. */
export const CERUDEN_ACP_DIRECT_MCP_AGENT_ENV = 'CERUDEN_ACP_DIRECT_MCP_AGENT'

/** Where Ceruden publishes each session of a shared tool process: the variable that names the tool's
 *  session, the process's home (and its default) and the folder under it. A bot's file says so, so
 *  Ceruden's CLI refuses a bot's tool whose token never arrived instead of running it as the owner. */
export const SHARED_TOOL_PROCESS_SESSION_FILES = [
  {
    provider: 'hermes',
    // A delegated subagent and the rest of a compressed turn get a new session id; the chat id stays.
    sessionIdEnvs: ['HERMES_SESSION_ID', 'HERMES_SESSION_CHAT_ID'],
    homeEnv: 'HERMES_HOME',
    defaultHome: '.hermes',
    dir: 'ceruden-sessions',
    readsTokenFromFile: false
  },
  {
    provider: 'antigravity',
    // Shared `agy acp` exports these to every tool shell without a plugin.
    sessionIdEnvs: ['ANTIGRAVITY_CONVERSATION_ID'],
    homeEnv: 'ANTIGRAVITY_APP_DATA_DIR',
    defaultHome: '.gemini/antigravity-cli',
    dir: 'ceruden-sessions',
    readsTokenFromFile: true
  }
] as const
/** The session ids Ceruden writes and reads as file names. */
export const SHARED_TOOL_PROCESS_SESSION_ID_PATTERN = '[A-Za-z0-9_-][A-Za-z0-9_.-]{0,199}'
/** Set in a bot session's published file; never an environment name, so it is never injected. */
export const SHARED_TOOL_PROCESS_BOT_FIELD = 'cerudenBot'
/** Set in a shared tool process session's published file to inject per-chat visuals instructions. */
export const SHARED_TOOL_PROCESS_VISUALS_PROMPT_FIELD = 'cerudenVisualsPrompt'

/** A bot run's key to Ceruden's bot tool relay; the host names the calling bot by it, never by the session id. */
export const BOT_TOOLS_TOKEN_ENV = 'CERUDEN_BOT_TOOLS_TOKEN'

/** A non-bot session's key to the relay for its host's MCP servers; it names no bot. */
export const MCP_TOKEN_ENV = 'CERUDEN_MCP_TOKEN'

/** Which runtime the `ceruden` CLI targets; an inherited one points a child's CLI at another Ceruden. */
export const REMOTE_RUNTIME_SELECTOR_ENV_KEYS = [
  'CERUDEN_ENVIRONMENT',
  'CERUDEN_PAIRING_CODE',
  'CERUDEN_REMOTE_PAIRING'
] as const

/** The names that route Ceruden's CLI, as the seal sets them; a shared process's tools need them too,
 *  and one the seal left unset must not keep the value of whoever started the shared process. */
export const SHARED_TOOL_PROCESS_CLI_ENV: readonly string[] = [
  CERUDEN_STRUCTURED_SESSION_ENV,
  'CERUDEN_USER_DATA_PATH',
  'CERUDEN_CLI_COMMAND',
  ...REMOTE_RUNTIME_SELECTOR_ENV_KEYS,
  RUNTIME_SOURCE_ID_ENV,
  RUNTIME_SOURCE_INCARNATION_ENV,
  RUNTIME_SOURCE_PROFILE_PATH_ENV
]

/** What names the calling chat or bot: a process other chats share must never carry one chat's. */
export const CALLER_IDENTITY_ENV: readonly string[] = [
  CERUDEN_AGENT_SESSION_ID_ENV,
  'CERUDEN_TERMINAL_HANDLE',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV
]

export function readInjectedBotToken(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const value = env[BOT_TOOLS_TOKEN_ENV]?.trim()
  return value ? value : undefined
}

export function readInjectedAgentSessionId(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const value = env[CERUDEN_AGENT_SESSION_ID_ENV]?.trim()
  return value ? value : undefined
}

/** Match the resolved host mailbox address: workers retain their minted handle; other sessions use ceruden_session_id:<id>. The CLI cannot call the host resolver. */
export function injectedSessionAddress(
  env: Readonly<Record<string, string | undefined>> = process.env
): string | undefined {
  const sessionId = readInjectedAgentSessionId(env)
  if (!sessionId) {
    return undefined
  }
  const ownHandle = env.CERUDEN_TERMINAL_HANDLE
  return isStructuredWorkerHandle(ownHandle)
    ? ownHandle
    : `${CERUDEN_SESSION_ADDRESS_PREFIX}${sessionId}`
}
