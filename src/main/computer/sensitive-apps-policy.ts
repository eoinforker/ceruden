import { RuntimeClientError } from './runtime-client-error'
import {
  AUTH_SHEET_KEYWORDS,
  OS_AUTH_BUNDLE_EXACT,
  OS_AUTH_BUNDLE_PREFIXES,
  OS_AUTH_LOCALIZED_PHRASES,
  OS_AUTH_PROCESS_NAMES,
  PASSWORD_MANAGER_BUNDLE_EXACT,
  PASSWORD_MANAGER_BUNDLE_PREFIXES,
  PASSWORD_MANAGER_NAMES,
  SENSITIVE_SETTINGS_PANE_PHRASES,
  SYSTEM_SETTINGS_BUNDLE_IDS,
  SYSTEM_SETTINGS_NAMES,
  USER_NOTIFICATION_CENTER_IDENTIFIERS
} from './sensitive-apps-catalog'

export type ComputerUseCaptureScope = 'window' | 'screen' | 'whole-screen'

export type ComputerUseAppTarget = {
  app?: string | null
  name?: string | null
  bundleId?: string | null
  processName?: string | null
  windowTitle?: string | null
  captureScope?: ComputerUseCaptureScope
  isLocked?: boolean
}

export type ComputerUseAppPolicy = {
  /** When non-empty, refuse whole-screen captures and allow only explicitly listed apps or bundle IDs. */
  allowedApps?: readonly string[] | null
}

export type ComputerUseBlockReason =
  | 'sensitive_password_manager'
  | 'sensitive_os_auth'
  | 'sensitive_system_settings'
  | 'whole_screen_capture_blocked'
  | 'app_not_allowlisted'

export type ComputerUseAppPolicyDecision =
  | { allowed: true }
  | {
      allowed: false
      code: 'app_blocked'
      reason: ComputerUseBlockReason
      matchedRule: string
      message: string
    }

// Strip Unicode control and format characters so invisible padding cannot bypass blocklist matching.
const CONTROL_OR_FORMAT_CHARS = /[\p{Cc}\p{Cf}]/gu
const COLLAPSE_WHITESPACE = /\s+/g
const SMART_APOSTROPHE = /[\u2018\u2019\u02bc]/g
const EXECUTABLE_SUFFIX = /\.(?:exe|app|bin)$/i

type NormalizedIdentifiers = {
  raw: string[]
  bundleIds: string[]
  basenames: string[]
  displayName: string
}

function normalizeToken(value: string | null | undefined): string {
  if (typeof value !== 'string') {
    return ''
  }
  return value
    .normalize('NFKC')
    .replace(CONTROL_OR_FORMAT_CHARS, '')
    .replace(SMART_APOSTROPHE, "'")
    .trim()
    .replace(COLLAPSE_WHITESPACE, ' ')
    .toLowerCase()
}

function extractBasename(normalized: string): string {
  if (!normalized) {
    return ''
  }
  const slashIndex = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'))
  const base = slashIndex >= 0 ? normalized.slice(slashIndex + 1) : normalized
  return base.replace(EXECUTABLE_SUFFIX, '').trim()
}

function collectNormalizedIdentifiers(target: ComputerUseAppTarget): NormalizedIdentifiers {
  const rawSet = new Set<string>()
  const baseSet = new Set<string>()
  const bundleSet = new Set<string>()
  for (const candidate of [target.app, target.name, target.bundleId, target.processName]) {
    const normalized = normalizeToken(candidate)
    if (!normalized) {
      continue
    }
    rawSet.add(normalized)
    const base = extractBasename(normalized)
    if (base) {
      baseSet.add(base)
    }
  }
  const normalizedBundle = normalizeToken(target.bundleId)
  if (normalizedBundle) {
    bundleSet.add(normalizedBundle)
  }
  // Callers frequently pass a bundle ID in `params.app` (for example `com.apple.Passwords`).
  const normalizedApp = normalizeToken(target.app)
  if (normalizedApp.includes('.')) {
    bundleSet.add(normalizedApp)
  }
  const displayName =
    target.name?.trim() ||
    target.app?.trim() ||
    target.bundleId?.trim() ||
    target.processName?.trim() ||
    'unknown app'
  return { raw: [...rawSet], bundleIds: [...bundleSet], basenames: [...baseSet], displayName }
}

function matchBundle(
  bundleIds: readonly string[],
  exact: ReadonlySet<string>,
  prefixes: readonly string[]
): string | null {
  for (const bundleId of bundleIds) {
    if (exact.has(bundleId)) {
      return bundleId
    }
    const prefix = prefixes.find((candidate) => bundleId.startsWith(candidate))
    if (prefix) {
      return prefix
    }
  }
  return null
}

function matchesPasswordManager(ids: NormalizedIdentifiers): string | null {
  return (
    matchBundle(ids.bundleIds, PASSWORD_MANAGER_BUNDLE_EXACT, PASSWORD_MANAGER_BUNDLE_PREFIXES) ??
    [...ids.raw, ...ids.basenames].find((token) => PASSWORD_MANAGER_NAMES.has(token)) ??
    null
  )
}

function matchesOsAuthSurface(
  ids: NormalizedIdentifiers,
  normalizedWindowTitle: string
): string | null {
  const bundleMatch = matchBundle(ids.bundleIds, OS_AUTH_BUNDLE_EXACT, OS_AUTH_BUNDLE_PREFIXES)
  if (bundleMatch) {
    return bundleMatch
  }
  for (const token of [...ids.raw, ...ids.basenames]) {
    if (
      OS_AUTH_PROCESS_NAMES.has(token) ||
      token.includes('polkit') ||
      token.includes('askpass') ||
      token.startsWith('pinentry')
    ) {
      return token
    }
  }
  const isUserNotificationCenter = [...ids.raw, ...ids.bundleIds, ...ids.basenames].some((token) =>
    USER_NOTIFICATION_CENTER_IDENTIFIERS.has(token)
  )
  if (isUserNotificationCenter) {
    if (!normalizedWindowTitle) {
      return 'usernotificationcenter'
    }
    const authKeyword = AUTH_SHEET_KEYWORDS.find((kw) => normalizedWindowTitle.includes(kw))
    if (authKeyword) {
      return `usernotificationcenter:${authKeyword}`
    }
  }
  for (const surface of [...ids.raw, normalizedWindowTitle]) {
    if (!surface) {
      continue
    }
    const phrase = OS_AUTH_LOCALIZED_PHRASES.find((candidate) => surface.includes(candidate))
    if (phrase) {
      return phrase
    }
  }
  return null
}

function matchesSensitiveSystemSettings(
  ids: NormalizedIdentifiers,
  normalizedWindowTitle: string,
  isLocked: boolean
): string | null {
  const isSystemSettings =
    ids.bundleIds.some((bundleId) => SYSTEM_SETTINGS_BUNDLE_IDS.has(bundleId)) ||
    [...ids.raw, ...ids.basenames].some((token) => SYSTEM_SETTINGS_NAMES.has(token))
  if (!isSystemSettings) {
    return null
  }
  if (isLocked) {
    return 'system-settings:locked'
  }
  const pane = normalizedWindowTitle
    ? SENSITIVE_SETTINGS_PANE_PHRASES.find((candidate) => normalizedWindowTitle.includes(candidate))
    : undefined
  return pane ? `system-settings:${pane}` : null
}

export function normalizeAllowedApps(entries: readonly string[] | null | undefined): string[] {
  if (!entries || entries.length === 0) {
    return []
  }
  const seen = new Set<string>()
  const normalizedList: string[] = []
  for (const entry of entries) {
    const normalized = normalizeToken(entry)
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized)
      normalizedList.push(normalized)
    }
  }
  return normalizedList
}

export function parseAllowedAppsList(raw: string | null | undefined): string[] {
  return typeof raw === 'string' && raw.trim().length > 0
    ? normalizeAllowedApps(raw.split(/[,\n;]+/))
    : []
}

function targetMatchesAllowedApps(
  ids: NormalizedIdentifiers,
  allowedApps: readonly string[]
): boolean {
  const allowedSet = new Set<string>()
  for (const entry of allowedApps) {
    allowedSet.add(entry)
    const base = extractBasename(entry)
    if (base) {
      allowedSet.add(base)
    }
  }
  return [...ids.raw, ...ids.bundleIds, ...ids.basenames].some((token) => allowedSet.has(token))
}

function blockedDecision(
  reason: ComputerUseBlockReason,
  matchedRule: string,
  message: string
): ComputerUseAppPolicyDecision {
  return { allowed: false, code: 'app_blocked', reason, matchedRule, message }
}

export function evaluateComputerUseAppPolicy(
  target: ComputerUseAppTarget,
  policy: ComputerUseAppPolicy = {}
): ComputerUseAppPolicyDecision {
  const ids = collectNormalizedIdentifiers(target)
  const normalizedWindowTitle = normalizeToken(target.windowTitle)

  // Hard blocklist always takes precedence and cannot be bypassed by allowedApps.
  const passwordManagerMatch = matchesPasswordManager(ids)
  if (passwordManagerMatch) {
    return blockedDecision(
      'sensitive_password_manager',
      passwordManagerMatch,
      `Computer Use blocked interaction with '${ids.displayName}' because password managers and credential vaults are always protected. Ask the user to handle this manually.`
    )
  }

  const osAuthMatch = matchesOsAuthSurface(ids, normalizedWindowTitle)
  if (osAuthMatch) {
    return blockedDecision(
      'sensitive_os_auth',
      osAuthMatch,
      `Computer Use blocked interaction with '${ids.displayName}' because OS authentication and security prompts are always protected. Ask the user to complete this prompt manually.`
    )
  }

  const settingsMatch = matchesSensitiveSystemSettings(
    ids,
    normalizedWindowTitle,
    target.isLocked === true
  )
  if (settingsMatch) {
    return blockedDecision(
      'sensitive_system_settings',
      settingsMatch,
      `Computer Use blocked interaction with '${ids.displayName}' because sensitive Privacy & Security settings panes are protected. Ask the user to change this setting manually.`
    )
  }

  const allowedApps = normalizeAllowedApps(policy.allowedApps)
  if (allowedApps.length > 0) {
    const isWholeScreen =
      target.captureScope === 'screen' ||
      target.captureScope === 'whole-screen' ||
      ids.raw.length === 0
    if (isWholeScreen) {
      return blockedDecision(
        'whole_screen_capture_blocked',
        'allowed_apps_whole_screen_denied',
        'Computer Use refused a whole-screen capture because a per-app allowlist is active. Target an explicitly approved app window instead.'
      )
    }
    if (!targetMatchesAllowedApps(ids, allowedApps)) {
      return blockedDecision(
        'app_not_allowlisted',
        'allowed_apps_mismatch',
        `Computer Use blocked '${ids.displayName}' because it is not in the configured allowedApps list.`
      )
    }
  }

  return { allowed: true }
}

export function assertComputerUseTargetAllowed(
  target: ComputerUseAppTarget,
  policy?: ComputerUseAppPolicy
): void {
  const decision = evaluateComputerUseAppPolicy(target, policy)
  if (!decision.allowed) {
    throw new RuntimeClientError(decision.code, decision.message)
  }
}
