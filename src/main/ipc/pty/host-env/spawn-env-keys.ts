import { CERUDEN_AGENT_SESSION_ID_ENV } from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { CLAUDE_HOOK_PLUGIN_DIR_ENV } from '../../../../shared/agent-hook-listener/providers/claude/claude-hook-plugin'
import { CERUDEN_STRUCTURED_SESSION_ENV } from '../../../../shared/agent-launch/environment/structured-session-marker'
import {
  CERUDEN_SCRUB_SAFE_LAUNCH_ENV,
  CERUDEN_SCRUB_SAFE_PANE_ENV
} from '../../../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'

export const AGENT_HOOK_RUNTIME_ENV_KEYS = [
  'CERUDEN_AGENT_HOOK_PORT',
  'CERUDEN_AGENT_HOOK_TOKEN',
  'CERUDEN_AGENT_HOOK_ENV',
  'CERUDEN_AGENT_HOOK_VERSION',
  'CERUDEN_AGENT_HOOK_TRANSPORT',
  'CERUDEN_AGENT_HOOK_ENDPOINT',
  CLAUDE_HOOK_PLUGIN_DIR_ENV,
  // Remove the reverted inherited path still present in older PTYs (#2778).
  'CERUDEN_CLAUDE_AGENT_STATUS_SETTINGS'
] as const

export const AGENT_PANE_HOOK_ENV_KEYS = [
  'CERUDEN_PANE_KEY',
  'CERUDEN_TAB_ID',
  'CERUDEN_WORKTREE_ID',
  'CERUDEN_AGENT_LAUNCH_TOKEN',
  CERUDEN_SCRUB_SAFE_PANE_ENV,
  CERUDEN_SCRUB_SAFE_LAUNCH_ENV,
  ...AGENT_HOOK_RUNTIME_ENV_KEYS
] as const

// Inherited structured-session IDs would make every pane claim the parent orchestration caller.
export const CERUDEN_AGENT_SESSION_CALLER_ENV_KEYS = [
  CERUDEN_AGENT_SESSION_ID_ENV,
  CERUDEN_STRUCTURED_SESSION_ENV
] as const
