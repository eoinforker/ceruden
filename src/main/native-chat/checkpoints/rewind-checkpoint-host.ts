import { waitForPromiseWithSignal } from '../../../shared/concurrency/abort-signal-reason'
import { agentJournalSubmissionKey } from '../../../shared/agent-session/journal/agent-session-journal-item-key'
import type { AgentSessionRewindCheckpointAvailability } from '../../../shared/agent-session/lifecycle/rewind/agent-session-rewind'
import type { AgentSessionRewindReason } from '../../../shared/agent-session/lifecycle/rewind/agent-session-rewind-reasons'
import type {
  StructuredAgentSessionHostDeps,
  StructuredAgentSessionHostSession
} from '../agent-session-wire/host/structured-agent-session-host-types'
import { hostStructuredAgentSessionCurrentWork } from '../agent-session-wire/observations/structured-agent-session-host-current-work'
import { rewindCheckpointStorage } from './rewind-checkpoint-storage'
import { PendingRewindCaptures } from './rewind-checkpoint-pending-captures'
import { RewindCheckpointService, type RewindFileRestoreOutcome } from './rewind-checkpoint-service'
import {
  ACTIVE_RESTORE_SCOPE_TIMEOUT_MS,
  createRestoreFenceDeadline,
  normalizeWorkspaceWslDistro,
  resolveWorkspaceScope,
  WorkspaceRestoreWaitTimeoutError,
  workspaceScopesOverlap,
  type WorkspaceScope
} from './rewind-checkpoint-workspace-scope'

export type StructuredAgentSessionRewindCheckpoints = {
  captureTurnBaseline: (
    sessionId: string,
    clientMessageId: string,
    signal?: AbortSignal,
    skipSnapshot?: boolean
  ) => Promise<void>
  checkRewindCheckpoint: (
    sessionId: string,
    itemId: string,
    signal?: AbortSignal
  ) => Promise<AgentSessionRewindCheckpointAvailability>
  preflightRestoreForRewind: (
    sessionId: string,
    itemId: string
  ) => Promise<AgentSessionRewindReason | null>
  restoreForRewind: (
    sessionId: string,
    itemId: string,
    operationId: string
  ) => Promise<RewindFileRestoreOutcome>
  pruneAfterRewind: (sessionId: string, removedItemIds: readonly string[]) => Promise<void>
  wrapObserveCommittedRows: (
    upstream?: StructuredAgentSessionHostDeps['observeCommittedRows']
  ) => NonNullable<StructuredAgentSessionHostDeps['observeCommittedRows']>
  deleteSessionCheckpoints: (sessionId: string) => Promise<void>
}

export function createStructuredAgentSessionRewindCheckpoints(
  readHost: () => {
    deps: StructuredAgentSessionHostDeps
    sessions: ReadonlyMap<string, StructuredAgentSessionHostSession>
    conversationDelivery?: { loop: { isRunning: (id: string) => boolean } }
    runtimeState: {
      hasDeliveryWork: (id: string) => boolean
      startFlights?: { has: (id: string) => boolean; startingSessionIds: () => string[] }
    }
    clientDelivery: { childWorkOpen: (id: string) => boolean }
    now: () => number
  }
): StructuredAgentSessionRewindCheckpoints {
  let service: RewindCheckpointService | null = null
  const getService = (): RewindCheckpointService => {
    if (!service) {
      const { deps, now } = readHost()
      service = new RewindCheckpointService(
        rewindCheckpointStorage(deps.journalDatabase),
        deps.logger,
        now
      )
    }
    return service
  }

  const resolveSessionDirectory = async (
    sessionId: string,
    signal?: AbortSignal,
    failClosedOnRestoreTimeout = false
  ): Promise<{ cwd: string; wslDistro: string | null } | null> => {
    if (signal?.aborted) {
      return null
    }
    const { deps } = readHost()
    const record = deps.store.getRecord(sessionId)
    if (!record) {
      return null
    }
    const wslDistro = record.location.wslDistro ?? null
    if (record.launchDirectory) {
      return { cwd: record.launchDirectory, wslDistro }
    }
    if (!deps.resolveWorkspacePath) {
      return null
    }
    const deadline = failClosedOnRestoreTimeout
      ? createRestoreFenceDeadline(signal, ACTIVE_RESTORE_SCOPE_TIMEOUT_MS)
      : null
    try {
      const resolved = deps.resolveWorkspacePath(record.location.workspaceId)
      const waitSignal = deadline?.signal ?? signal
      const cwd = await (waitSignal ? waitForPromiseWithSignal(resolved, waitSignal) : resolved)
      return cwd ? { cwd, wslDistro } : null
    } catch {
      if (deadline?.timedOut() && !signal?.aborted && service?.hasActiveRestore(sessionId)) {
        throw new WorkspaceRestoreWaitTimeoutError()
      }
      return null
    } finally {
      deadline?.cleanup()
    }
  }

  const isWorkspaceBusy = async (
    cwd: string,
    wslDistro: string | null,
    excludingSessionId: string,
    signal?: AbortSignal
  ): Promise<boolean> => {
    if (signal?.aborted) {
      return false
    }
    const { deps, sessions, conversationDelivery, runtimeState, clientDelivery } = readHost()
    const targetRecord = deps.store.getRecord(excludingSessionId)
    const targetWorkspaceId = targetRecord?.location.workspaceId
    const targetDistro = normalizeWorkspaceWslDistro(cwd, wslDistro)
    let targetScope: WorkspaceScope | null = null
    const candidateSessionIds = new Set<string>([
      ...sessions.keys(),
      ...(runtimeState.startFlights?.startingSessionIds() ?? [])
    ])
    for (const otherId of candidateSessionIds) {
      if (signal?.aborted) {
        return false
      }
      if (otherId === excludingSessionId) {
        continue
      }
      const otherRecord = deps.store.getRecord(otherId)
      if (!otherRecord) {
        continue
      }
      // Filter directory overlap BEFORE querying journal current work so unrelated chats pay zero reads.
      let overlaps =
        targetWorkspaceId !== undefined && otherRecord.location.workspaceId === targetWorkspaceId
      if (!overlaps) {
        const otherDir = await resolveSessionDirectory(otherId, signal)
        if (!otherDir) {
          continue
        }
        if (normalizeWorkspaceWslDistro(otherDir.cwd, otherDir.wslDistro) !== targetDistro) {
          continue
        }
        if (otherDir.cwd === cwd) {
          overlaps = true
        } else {
          targetScope ??= await resolveWorkspaceScope(cwd, wslDistro, {
            resolveWslTopLevel: true,
            resolveWslRealPath: true,
            ...(signal ? { signal } : {})
          })
          const otherScope = await resolveWorkspaceScope(otherDir.cwd, otherDir.wslDistro, {
            resolveWslRealPath: true,
            ...(signal ? { signal } : {})
          })
          overlaps = workspaceScopesOverlap(targetScope, otherScope)
        }
      }
      if (!overlaps) {
        continue
      }
      const active =
        (runtimeState.startFlights?.has(otherId) ?? false) ||
        (conversationDelivery?.loop.isRunning(otherId) ?? false) ||
        runtimeState.hasDeliveryWork(otherId) ||
        clientDelivery.childWorkOpen(otherId) ||
        (
          await hostStructuredAgentSessionCurrentWork(
            { store: deps.store, sessions },
            otherId,
            signal
          ).catch(() => null)
        )?.working() === true
      if (active) {
        return true
      }
    }
    return false
  }

  const pendingCaptures = new PendingRewindCaptures()

  const waitForActiveRestoreIfNeeded = async (
    sessionId: string,
    workspaceId: string | undefined,
    signal?: AbortSignal
  ): Promise<{ cwd: string; wslDistro: string | null } | null | undefined> => {
    if (!service?.hasActiveRestore(sessionId)) {
      return undefined
    }
    const dir = await resolveSessionDirectory(sessionId, signal, true)
    if (signal?.aborted) {
      return null
    }
    await service.waitForWorkspaceRestore(
      dir?.cwd ?? null,
      dir?.wslDistro ?? null,
      signal,
      sessionId,
      workspaceId
    )
    return dir
  }

  return {
    captureTurnBaseline: async (sessionId, clientMessageId, signal, skipSnapshot) => {
      if (signal?.aborted) {
        return
      }
      const { deps } = readHost()
      const record = deps.store.getRecord(sessionId)
      const shouldCapture =
        skipSnapshot !== true &&
        Boolean(record && deps.agents.registration(record.provider)?.definition.capabilities.rewind)
      const workspaceId = record?.location.workspaceId
      const fencedDir = await waitForActiveRestoreIfNeeded(sessionId, workspaceId, signal)
      if (!shouldCapture || signal?.aborted) {
        return
      }
      // Run the git baseline snapshot concurrently with provider dispatch once the restore fence is clear;
      // rewind reads, restores, and prunes drain pendingCaptures before inspecting checkpoint state.
      const runCapture = async (): Promise<void> => {
        const dir =
          fencedDir !== undefined ? fencedDir : await resolveSessionDirectory(sessionId, signal)
        if (!dir || signal?.aborted) {
          return
        }
        await getService().captureTurnBaseline({
          sessionId,
          itemId: agentJournalSubmissionKey(clientMessageId),
          cwd: dir.cwd,
          wslDistro: dir.wslDistro,
          ...(workspaceId !== undefined ? { workspaceId } : {}),
          signal
        })
      }
      pendingCaptures.track(sessionId, runCapture())
    },
    checkRewindCheckpoint: async (sessionId, itemId, signal) => {
      await pendingCaptures.wait(sessionId, signal)
      return getService().checkRewindCheckpoint({ sessionId, itemId, isWorkspaceBusy, signal })
    },
    preflightRestoreForRewind: async (sessionId, itemId) => {
      await pendingCaptures.wait(sessionId)
      return getService().preflightRestoreForRewind({ sessionId, itemId, isWorkspaceBusy })
    },
    restoreForRewind: async (sessionId, itemId, operationId) => {
      await pendingCaptures.wait(sessionId)
      const workspaceId = readHost().deps.store.getRecord(sessionId)?.location.workspaceId
      return getService().restoreForRewind({
        sessionId,
        itemId,
        operationId,
        ...(workspaceId !== undefined ? { workspaceId } : {}),
        isWorkspaceBusy
      })
    },
    pruneAfterRewind: async (sessionId, removedItemIds) => {
      await pendingCaptures.wait(sessionId)
      return getService().pruneAfterRewind(sessionId, removedItemIds)
    },
    wrapObserveCommittedRows: (upstream) => (sessionId, journal, rows) => {
      upstream?.(sessionId, journal, rows)
      const removed = rows?.publication?.removedItemIds
      if (removed && removed.length > 0) {
        const rewind = readHost().deps.store.getRecord(sessionId)?.rewind
        const keepFailedTarget =
          rewind?.filesRestored === false
            ? new Set([rewind.itemId, ...(rewind.providerItemId ? [rewind.providerItemId] : [])])
            : null
        const toPrune = keepFailedTarget
          ? removed.filter((id) => !keepFailedTarget.has(id))
          : removed
        if (toPrune.length > 0) {
          void pendingCaptures
            .wait(sessionId)
            .then(() => getService().pruneAfterRewind(sessionId, toPrune))
        }
      }
    },
    deleteSessionCheckpoints: async (sessionId) => {
      await pendingCaptures.wait(sessionId)
      return getService().deleteSessionCheckpoints(sessionId)
    }
  }
}
