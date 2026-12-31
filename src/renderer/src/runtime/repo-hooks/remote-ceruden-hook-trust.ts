import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import {
  getRepoExecutionHostId,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { hasRuntimeRpcErrorCode } from '../../../../shared/remote-runtime/rpc/runtime-rpc-error-code'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { UiMutateCerudenHookTrustParams } from '../../../../shared/rpc-contract/client-ui/client-ui-hook-trust-params'
import {
  withCerudenHookRepoAlwaysTrusted,
  withCerudenHookScriptConfirmed
} from '../../../../shared/workspace-setup/hooks/ceruden-hook-trust-entries'
import type { PersistedTrustedCerudenHooks } from '../../../../shared/workspace-setup/ceruden-yaml-hook-types'
import { sanitizeTrustedCerudenHooks } from '@/store/slices/ui/ui-slice-hydration-sanitizers'
import { callRuntimeRpc } from '../rpc/calls/runtime-rpc-call'
import { ipcOrRuntimeTargetForHostId } from '../rpc/targets/runtime-client-target'

const pairedTrustSyncChains = new Map<string, Promise<void>>()
const pairedTrustListeners = new Map<string, Set<(trust: PersistedTrustedCerudenHooks) => void>>()
const pairedTrustRevisionByEnv = new Map<string, number>()
const pairedTrustLatestByEnv = new Map<string, PersistedTrustedCerudenHooks>()

export function isPairedRuntimeHostId(hostId: ExecutionHostId | null | undefined): boolean {
  return parseExecutionHostId(hostId)?.kind === 'runtime'
}

/** Narrow desktop's multi-host repo list to the paired server's own repos, matching `runtime.listRepos()`. */
export function reposForPairedHookTrustHost(
  repos: readonly Repo[],
  hostId: ExecutionHostId | null | undefined
): readonly Repo[] {
  return isPairedRuntimeHostId(hostId)
    ? repos.filter((repo) => getRepoExecutionHostId(repo) === hostId)
    : repos
}

export function applyCerudenHookTrustMutation(
  current: PersistedTrustedCerudenHooks,
  mutation: UiMutateCerudenHookTrustParams
): PersistedTrustedCerudenHooks {
  if (mutation.action === 'confirm') {
    return withCerudenHookScriptConfirmed(
      current,
      mutation.repoId,
      mutation.kind,
      mutation.contentHash
    )
  }
  if (mutation.action === 'alwaysTrust') {
    return withCerudenHookRepoAlwaysTrusted(current, mutation.repoId)
  }
  if (!(mutation.repoId in current)) {
    return current
  }
  const next = { ...current }
  delete next[mutation.repoId]
  return next
}

function notifyPairedTrustListeners(
  environmentId: string,
  trust: PersistedTrustedCerudenHooks
): void {
  const listeners = pairedTrustListeners.get(environmentId)
  if (!listeners) {
    return
  }
  for (const listener of listeners) {
    listener(trust)
  }
}

function recordWrittenPairedTrust(
  environmentId: string,
  trust: PersistedTrustedCerudenHooks
): PersistedTrustedCerudenHooks {
  pairedTrustRevisionByEnv.set(
    environmentId,
    (pairedTrustRevisionByEnv.get(environmentId) ?? 0) + 1
  )
  pairedTrustLatestByEnv.set(environmentId, trust)
  notifyPairedTrustListeners(environmentId, trust)
  return trust
}

export function subscribePairedHostCerudenHookTrust(
  hostId: ExecutionHostId | null | undefined,
  listener: (trust: PersistedTrustedCerudenHooks) => void
): () => void {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target || target.kind !== 'environment') {
    return () => {}
  }
  const envId = target.environmentId
  let listeners = pairedTrustListeners.get(envId)
  if (!listeners) {
    listeners = new Set()
    pairedTrustListeners.set(envId, listeners)
  }
  listeners.add(listener)
  return () => {
    const current = pairedTrustListeners.get(envId)
    current?.delete(listener)
    if (current?.size === 0) {
      pairedTrustListeners.delete(envId)
    }
  }
}

export async function readPairedHostCerudenHookTrust(
  hostId: ExecutionHostId | null | undefined,
  options: { signal?: AbortSignal; background?: boolean } = {}
): Promise<PersistedTrustedCerudenHooks | null> {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target || target.kind !== 'environment') {
    return null
  }
  const envId = target.environmentId
  const pendingWrite = pairedTrustSyncChains.get(envId)
  if (pendingWrite) {
    await waitForPromiseWithSignal(pendingWrite, options.signal)
  }
  const startRevision = pairedTrustRevisionByEnv.get(envId) ?? 0
  const response = await callRuntimeRpc<{ ui?: { trustedCerudenHooks?: unknown } }>(
    target,
    'ui.get',
    undefined,
    {
      timeoutMs: 15_000,
      ...(options.signal ? { signal: options.signal } : {}),
      ...(options.background ? { background: true } : {})
    }
  )
  // A write finished while this read was in flight; never clobber subscribers with pre-write data.
  if ((pairedTrustRevisionByEnv.get(envId) ?? 0) !== startRevision) {
    return (
      pairedTrustLatestByEnv.get(envId) ??
      sanitizeTrustedCerudenHooks(response?.ui?.trustedCerudenHooks)
    )
  }
  const trust = sanitizeTrustedCerudenHooks(response?.ui?.trustedCerudenHooks)
  pairedTrustLatestByEnv.set(envId, trust)
  notifyPairedTrustListeners(envId, trust)
  return trust
}

/** Mutate `trustedCerudenHooks` atomically on a paired server, falling back to serialized `ui.get`/`ui.set` on older hosts. */
export function mutatePairedHostCerudenHookTrust(
  hostId: ExecutionHostId | null | undefined,
  mutation: UiMutateCerudenHookTrustParams
): Promise<PersistedTrustedCerudenHooks | null> {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target || target.kind !== 'environment') {
    return Promise.resolve(null)
  }
  const envId = target.environmentId
  const prior = pairedTrustSyncChains.get(envId) ?? Promise.resolve()
  const next = prior.then(async () => {
    try {
      const saved = await callRuntimeRpc<{ ui?: { trustedCerudenHooks?: unknown } }>(
        target,
        'ui.mutateCerudenHookTrust',
        mutation,
        { timeoutMs: 15_000 }
      )
      return recordWrittenPairedTrust(
        envId,
        sanitizeTrustedCerudenHooks(saved?.ui?.trustedCerudenHooks)
      )
    } catch (error) {
      if (!hasRuntimeRpcErrorCode(error, 'method_not_found')) {
        throw error
      }
      // Older paired servers lack `ui.mutateCerudenHookTrust`; fall back to a serialized read-modify-write.
      const response = await callRuntimeRpc<{ ui?: { trustedCerudenHooks?: unknown } }>(
        target,
        'ui.get',
        undefined,
        { timeoutMs: 15_000 }
      )
      const current = sanitizeTrustedCerudenHooks(response?.ui?.trustedCerudenHooks)
      const updated = applyCerudenHookTrustMutation(current, mutation)
      if (updated === current) {
        return recordWrittenPairedTrust(envId, current)
      }
      const saved = await callRuntimeRpc<{ ui?: { trustedCerudenHooks?: unknown } }>(
        target,
        'ui.set',
        { trustedCerudenHooks: updated },
        { timeoutMs: 15_000 }
      )
      return recordWrittenPairedTrust(
        envId,
        sanitizeTrustedCerudenHooks(saved?.ui?.trustedCerudenHooks ?? updated)
      )
    }
  })
  const settled = next.then(
    () => undefined,
    () => undefined
  )
  pairedTrustSyncChains.set(envId, settled)
  void settled.finally(() => {
    if (pairedTrustSyncChains.get(envId) === settled) {
      pairedTrustSyncChains.delete(envId)
    }
  })
  return next
}

export function syncPairedHostCerudenHookTrustMutation(
  hostId: ExecutionHostId | null | undefined,
  mutation: UiMutateCerudenHookTrustParams,
  options: { silent?: boolean } = {}
): void {
  if (!isPairedRuntimeHostId(hostId)) {
    return
  }
  void mutatePairedHostCerudenHookTrust(hostId, mutation).catch((error) => {
    console.error('[ceruden-hook-trust] failed to sync trust to paired host:', error)
    if (options.silent) {
      return
    }
    toast.error(
      translate(
        'worktree.archiveTrust.inspectionFailed',
        "Couldn't load ceruden.yaml for approval."
      ),
      {
        description: translate(
          'worktree.archiveTrust.inspectionFailedDescription',
          'Check that the repository host is reachable and ceruden.yaml is valid, then try again.'
        )
      }
    )
  })
}
