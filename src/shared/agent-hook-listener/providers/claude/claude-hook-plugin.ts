/** Ceruden's Claude status hooks as a plugin folder, for a Claude whose config folder Ceruden never hooked. */
export const CLAUDE_HOOK_PLUGIN_DIR_ENV = 'CERUDEN_CLAUDE_HOOK_PLUGIN_DIR'

export const CLAUDE_HOOK_PLUGIN_NAME = 'ceruden-status-hooks'

// Base64 of the fixed `$ProgressPreference='SilentlyContinue'; ` lead every Ceruden -EncodedCommand hook starts with.
const CERUDEN_ENCODED_HOOK_LEAD =
  'JABQAHIAbwBnAHIAZQBzAHMAUAByAGUAZgBlAHIAZQBuAGMAZQA9ACcAUwBpAGwAZQBuAHQAbAB5AEMAbwBuAHQAaQBuAHUAZQAnADsA'

/** Matches any Ceruden-managed hook command in a settings file: script paths with either separator (JSON-escaped), the native .exe, encoded PowerShell. */
export const CLAUDE_MANAGED_HOOK_COMMAND_PATTERN = String.raw`\.ceruden.{1,2}agent-hooks|ceruden-agent-hook\.exe|-EncodedCommand ${CERUDEN_ENCODED_HOOK_LEAD}`
