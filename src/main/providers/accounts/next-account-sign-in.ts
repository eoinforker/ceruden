import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  ClaudeManagedAccount,
  CodexManagedAccount
} from '../../../shared/agent-accounts/managed-account-types'
import type { getClaudeProfileRouter } from '../../claude-accounts/profiles/routing/claude-profile-installed-router'
import { claudeLaunchDestinationHome } from '../../claude/structured/launch/claude-launch-destination-home'
import {
  claudeStateFileAsync,
  isSameClaudeLogin,
  readClaudeFolderLoginAsync
} from '../../claude-accounts/sign-in/claude-account-folder'
import { isClaudeFolderLoginForAccount } from '../../claude-accounts/selection/observed-claude-managed-login'
import { CodexManagedHomePath } from '../../codex-accounts/managed-homes/codex-managed-home-path'
import {
  codexAuthMatchesManagedAccount,
  readCodexJwtExpiryMs
} from '../../codex-accounts/credentials/codex-auth-identity'
import { hasStoredCodexSubscription } from '../../codex-accounts/credentials/managed-codex-auth-readiness'
import { readClaudeOAuthCredentials } from '../../rate-limits/providers/claude/claude-oauth-credentials'

// Heuristic for automatic selection, not proof of logout: a refresh token rarely outlives months
// unused, and the margin keeps a recently lapsed (still renewable) login eligible.
const CODEX_LOGIN_DEAD_AFTER_EXPIRY_MS = 90 * 24 * 60 * 60 * 1000

const codexHomes = new CodexManagedHomePath()

export async function hasCodexSubscription(
  account: CodexManagedAccount,
  now: number
): Promise<boolean> {
  try {
    const home = await codexHomes.readHostOwnership(account.managedHomePath, account.id)
    const auth = home && (await readFile(join(home, 'auth.json'), 'utf8'))
    return Boolean(
      auth &&
      hasStoredCodexSubscription(auth) &&
      codexAuthMatchesManagedAccount(auth, account, null) &&
      !codexLoginLongDead(auth, now)
    )
  } catch {
    return false
  }
}

function codexLoginLongDead(auth: string, now: number): boolean {
  const expiresAt = readCodexJwtExpiryMs(JSON.parse(auth).tokens.access_token)
  return expiresAt !== null && expiresAt <= now - CODEX_LOGIN_DEAD_AFTER_EXPIRY_MS
}

export function claudeRecoveryLogin(
  router: NonNullable<ReturnType<typeof getClaudeProfileRouter>>,
  launchEnv: NodeJS.ProcessEnv
) {
  const system = router.systemDefaultHome()
  const systemKeychainHome = claudeLaunchDestinationHome(
    { provenance: 'system', configDir: system },
    launchEnv,
    router.userConfigDir()
  )
  const systemHome = systemKeychainHome ?? system
  const readIdentity = async (home: string) =>
    readClaudeFolderLoginAsync(await claudeStateFileAsync(home, router.userHome))
  let systemLogin: ReturnType<typeof readIdentity> | undefined
  let systemCredentials: Promise<boolean> | undefined
  return async (account: ClaudeManagedAccount) => {
    const profileHome = router.accountHome(account.id)
    const login = await readIdentity(profileHome)
    const home = login ? profileHome : systemHome
    const identity = login ?? (await (systemLogin ??= readIdentity(systemHome)))
    const matches = login
      ? isClaudeFolderLoginForAccount(router.savedAccounts(), account, login)
      : Boolean(identity && isSameClaudeLogin(identity, account))
    if (!matches) {
      return { home: profileHome, covered: false }
    }
    const checkLogin = () =>
      readClaudeOAuthCredentials({
        credentialsFileConfigDir: home,
        keychainConfigDir: login ? home : systemKeychainHome,
        unsuffixedKeychainFallback: !login
      }).then((credential) => {
        // Claude can't renew once its refresh token and any access token are past their stored expiry.
        const now = Date.now()
        const lapsed =
          (credential.refreshTokenExpiresAt ?? Infinity) <= now &&
          (!credential.token || (credential.accessTokenExpiresAt ?? Infinity) <= now)
        return !lapsed && Boolean(credential.token || credential.hasRefreshableCredentials)
      })
    return {
      home,
      covered: !login,
      checkLogin: login ? checkLogin : () => (systemCredentials ??= checkLogin())
    }
  }
}
