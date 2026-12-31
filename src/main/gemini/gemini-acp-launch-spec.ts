import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { GEMINI_ACP_DIALECT } from '../acp/acp-dialects/gemini-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { deliverGeminiInstructions } from '../acp/launch/acp-instructions'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import { hasReachedAppVersion } from '../../shared/app-lifecycle/identity/app-version'
import {
  GEMINI_MODEL_LIST_ARGS,
  GEMINI_MODEL_LIST_MIN_VERSION,
  parseGeminiModelListing
} from '../../shared/agent-session/options/model-catalog/gemini-model-list-probe'
import {
  resumeInvocationFromOptions,
  type StructuredAgentSessionHistory
} from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { geminiConfigDir } from './gemini-config-dir'

// Chats and terminals share Gemini's session store; `--resume` also takes `latest` or a list index.
const GEMINI_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: ['gemini'],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: (args) => {
    const invocation = resumeInvocationFromOptions(args, {
      targetless: [],
      markers: ['-r', '--resume']
    })
    return invocation?.target === 'latest' || /^\d+$/u.test(invocation?.target ?? '')
      ? { target: null }
      : invocation
  }
}

// Signed out, Gemini prints a manual sign-in URL, then reads the code from stdin, where ACP frames arrive.
function readGeminiSignInLine(line: string): string | null | undefined {
  const text = line.trim()
  if (!text.startsWith('https://accounts.google.com/')) {
    return undefined
  }
  const url = URL.parse(text)
  return url?.pathname === '/o/oauth2/v2/auth' &&
    url.searchParams.get('redirect_uri') === 'https://codeassist.google.com/authcode'
    ? text
    : null
}

export const GEMINI_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'gemini',
  command: 'gemini',
  // Start fail-closed in default so a saved `defaultApprovalMode` cannot approve edits before the
  // session's `permissionModeConfig` sets the chat's chosen mode.
  args: () => ['--acp', '--approval-mode', 'default'],
  // Signed out, Gemini would otherwise open a browser on the chat host and wait for its sign-in.
  env: { NO_BROWSER: 'true' },
  dialect: GEMINI_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('gemini')?.loginCommand ?? [],
  signIn: { read: readGeminiSignInLine },
  // A home root: Gemini keeps its state in `.gemini` under it.
  account: directoryAccountBinding('GEMINI_CLI_HOME', (homePath) => homePath),
  installDirectories: () => [],
  // 0.68.0 finishes replaying a loaded session before answering session/load; earlier releases
  // keep replaying after it, so old history could mix into the next turn.
  minimumVersions: ['0.68.0'],
  permissionModeConfig: {
    values: { ask: 'default', 'accept-edits': 'auto_edit', 'full-access': 'yolo' }
  },
  // 0.72.0 added `--list-models` without opening a session; older releases list in chats.
  modelDiscovery: {
    kind: 'command',
    args: GEMINI_MODEL_LIST_ARGS,
    parse: parseGeminiModelListing,
    listingNamesConfiguredModel: false,
    supportsVersion: (version) => hasReachedAppVersion(version, GEMINI_MODEL_LIST_MIN_VERSION)
  },
  // Project config is left out: one listing serves every folder, so it must not follow any one.
  modelConfigFiles: ({ env, homePath }) => {
    const dir = geminiConfigDir(env, homePath)
    return [join(dir, 'settings.json'), join(dir, '.env')]
  },
  instructions: deliverGeminiInstructions,
  instructionsInWorkspace: true,
  compaction: true,
  transcriptImport: null,
  sessionHistory: GEMINI_SESSION_HISTORY,
  // No session/close or delete: a naming task's session would stay in the user's Gemini history.
  keepsEverySession: true
}
