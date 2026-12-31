import { homedir } from 'node:os'
import {
  AntigravityChatAuthConfigError,
  resolveAntigravityChatAuthConfig
} from '../../../../../../shared/agent-accounts/antigravity/antigravity-chat-auth-config'
import type { AgentSessionUsageAccount } from '../../../../../../shared/agent-session/lifecycle/accounts/agent-session-account-usage'
import { hasUsageData } from '../../../../../../shared/agent-usage/display/usage-provider-windows'
import type {
  AntigravityAccountUsage,
  ProviderRateLimits,
  RateLimitState
} from '../../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { AGY_HOST_SELECTION } from '../../../../../antigravity/agy-account-selection'
import { agySignsInWithPersonalGoogle } from '../../../../../antigravity/antigravity-host-acp'
import { hostShellEnvironment } from '../../../../agent-session/environment/structured-agent-shell-environment'
import { probeAntigravityUsageVault } from '../../../../../antigravity/native-account-vault-probe'
import { antigravityCommandName } from '../../../../../rate-limits/providers/antigravity/antigravity-usage-command'
import {
  buildAntigravityHostProbeEnv,
  resolveAntigravityHostProgram
} from '../../../../../rate-limits/providers/antigravity/antigravity-usage-host-program'
import {
  getAntigravityAccountService,
  getAntigravityAccountVaultPath
} from '../../../../../antigravity/native-account-host'
import { isWslHostCerudendProcessAsync } from '../../../../../wsl/filesystem/wsl-guest-windows-drive-path'
import type { SessionAccountUsageReader } from './structured-agent-session-account-usage'

function unavailable(account: AgentSessionUsageAccount, error: string | null = null) {
  const rateLimits: ProviderRateLimits = {
    provider: 'antigravity',
    session: null,
    weekly: null,
    updatedAt: Date.now(),
    status: 'unavailable',
    error
  }
  if (
    account.kind === 'billing' &&
    (account.method === 'gemini-api-key' || account.method === 'agent-platform')
  ) {
    rateLimits.usageMetadata = { chatBilledMethod: account.method }
  }
  return { status: 'ok' as const, account, rateLimits }
}

function usable(reading: ProviderRateLimits | null | undefined) {
  return reading &&
    !reading.usageMetadata?.chatBilledMethod &&
    (reading.status === 'ok' ||
      ((reading.status === 'error' || reading.status === 'unavailable') && reading.error))
    ? reading
    : null
}

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) {
    return Promise.resolve(undefined)
  }
  return new Promise((resolve) => {
    const onAbort = (): void => resolve(undefined)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      () => {
        signal.removeEventListener('abort', onAbort)
        resolve(undefined)
      }
    )
  })
}

async function canReadAccounts(signal: AbortSignal): Promise<boolean> {
  const vault = await probeAntigravityUsageVault(getAntigravityAccountVaultPath())
  if (signal.aborted || vault.status === 'error') {
    return false
  }
  // Removals keep an empty vault file, which must not read agy's login before agy is found.
  if (vault.status === 'present') {
    const service = await getAntigravityAccountService({ runtime: 'host' })
    const { accountIds } = await service.readSelection()
    if (signal.aborted || accountIds.length > 0) {
      return !signal.aborted
    }
  }
  const platform = process.platform
  const env = buildAntigravityHostProbeEnv(await hostShellEnvironment(), platform)
  if (signal.aborted) {
    return false
  }
  return Boolean(await resolveAntigravityHostProgram(antigravityCommandName(), { platform, env }))
}

export const readAntigravityAccountUsage: SessionAccountUsageReader = async ({
  runtime,
  signal
}) => {
  if (signal.aborted) {
    return { status: 'failed' }
  }
  let method
  try {
    method = resolveAntigravityChatAuthConfig(
      runtime.requireStore().getSettings().antigravityChatAuth
    ).method
  } catch (error) {
    if (error instanceof AntigravityChatAuthConfigError) {
      return unavailable({ kind: 'unknown', reason: 'unreadable' }, error.message)
    }
    throw error
  }
  if (method === 'gemini-api-key' || method === 'agent-platform') {
    return unavailable({ kind: 'billing', method })
  }
  const eligible = await canReadAccounts(signal).catch(() => false)
  if (signal.aborted) {
    return { status: 'failed' }
  }
  if (!eligible) {
    return unavailable(
      method === 'oauth-business'
        ? { kind: 'billing', method }
        : { kind: 'unknown', reason: 'unreadable' }
    )
  }
  const guest = await isWslHostCerudendProcessAsync()
  if (signal.aborted) {
    return { status: 'failed' }
  }
  const vault = await getAntigravityAccountService({ runtime: 'host' })
    .then((service) => (signal.aborted ? null : service.listAccounts()))
    .catch(() => null)
  if (signal.aborted) {
    return { status: 'failed' }
  }
  const isBusiness = method === 'oauth-business'
  const current = vault?.currentAccount
  if (!vault || guest) {
    const email = current?.email?.trim()
    return unavailable(
      isBusiness
        ? { kind: 'billing', method, ...(email ? { email } : {}) }
        : email
          ? { kind: 'shared', email }
          : { kind: 'unknown', reason: 'unreadable' }
    )
  }
  const selected = AGY_HOST_SELECTION.target() === null ? null : vault.selectedAccountId
  const saved = vault.accounts.find((a) => a.id === selected)
  if (selected && !saved) {
    return unavailable({ kind: 'unknown', reason: 'unreadable' })
  }
  if (isBusiness) {
    if (!saved && (!current || current.unread)) {
      return unavailable({ kind: 'billing', method })
    }
  } else {
    const personal = saved || (await agySignsInWithPersonalGoogle(homedir()))
    if (signal.aborted) {
      return { status: 'failed' }
    }
    if (!personal) {
      return unavailable({ kind: 'billing', method: 'apiKey' })
    }
    if (!saved && !current) {
      return unavailable({ kind: 'unknown', reason: 'signedOut' })
    }
    if (!saved && current?.unread) {
      return unavailable({ kind: 'unknown', reason: 'keychainLocked' })
    }
  }
  const directEmail = current?.email?.trim()
  const account: AgentSessionUsageAccount = isBusiness
    ? {
        kind: 'billing',
        method,
        email: (saved ? saved.email : directEmail) ?? undefined,
        displayName: saved?.displayName
      }
    : saved
      ? { kind: 'managed', email: saved.email ?? '', displayName: saved.displayName }
      : directEmail
        ? { kind: 'shared', email: directEmail }
        : { kind: 'unknown', reason: 'unreadable' }
  const pickReading = (
    active: ProviderRateLimits | null,
    accounts: readonly AntigravityAccountUsage[] | undefined
  ): ProviderRateLimits | null => {
    const identity = active?.usageMetadata?.account
    if (saved) {
      const stored = accounts?.find((a) => a.accountId === saved.id)?.rateLimits
      return identity?.id === saved.id ? active : usable(stored)
    }
    return directEmail &&
      identity?.id === null &&
      identity.email?.trim().toLowerCase() === directEmail.toLowerCase()
      ? active
      : null
  }
  const readFromState = (state: RateLimitState | undefined): ProviderRateLimits | null => {
    const hostState = state?.antigravityTarget?.runtime === 'wsl' ? undefined : state
    return pickReading(usable(hostState?.antigravity), hostState?.antigravityAccounts)
  }
  const service = runtime.getUsageRateLimits()
  const cachedState = service ? await raceWithAbort(service.getState(), signal) : undefined
  if (signal.aborted) {
    return { status: 'failed' }
  }
  const cached = readFromState(cachedState)
  let fresh: ProviderRateLimits | null = null
  if (service && (saved || directEmail)) {
    let shouldRefresh = cachedState?.antigravityTarget?.runtime !== 'wsl'
    if (!shouldRefresh && typeof service.readAntigravityUsageForTarget === 'function') {
      const targetRead = await raceWithAbort(
        service.readAntigravityUsageForTarget({ runtime: 'host', wslDistro: null }, true, {
          allowDisabled: true,
          signal
        }),
        signal
      )
      if (signal.aborted) {
        return { status: 'failed' }
      }
      if (targetRead?.switched) {
        shouldRefresh = true
      } else if (targetRead) {
        fresh = pickReading(
          usable(targetRead.reading),
          targetRead.accounts.length > 0 ? targetRead.accounts : undefined
        )
      }
    }
    if (shouldRefresh && typeof service.refreshAntigravity === 'function') {
      // Explicit /usage poll (matching Claude); refreshes cached/empty readings on demand.
      const refreshed = await raceWithAbort(
        service.refreshAntigravity({ allowDisabled: true }),
        signal
      )
      if (signal.aborted) {
        return { status: 'failed' }
      }
      fresh = readFromState(refreshed)
    }
  }
  const reading =
    fresh?.status === 'ok' ? fresh : cached?.status === 'ok' ? cached : (fresh ?? cached)
  if (isBusiness && (!reading || reading.status !== 'ok' || !hasUsageData(reading))) {
    return unavailable(account)
  }
  return reading ? { status: 'ok', account, rateLimits: reading } : unavailable(account)
}
