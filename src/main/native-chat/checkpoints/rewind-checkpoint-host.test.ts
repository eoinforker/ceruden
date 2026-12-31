import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStructuredAgentSessionRewindCheckpoints } from './rewind-checkpoint-host'
import { RewindCheckpointService } from './rewind-checkpoint-service'
import {
  WorkspaceLockMap,
  WorkspaceRestoreWaitTimeoutError
} from './rewind-checkpoint-workspace-fence'
import type { StructuredAgentSessionHostDeps } from '../agent-session-wire/host/structured-agent-session-host-types'

afterEach(() => {
  vi.restoreAllMocks()
})

function makeHostFixture() {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixture supplies only the host deps read by rewind-checkpoint-host.
  const deps = {
    store: {
      getRecord: (sessionId: string) => ({
        sessionId,
        provider: 'claude',
        launchDirectory: '/tmp/repo',
        location: { workspaceId: 'ws-1', wslDistro: null }
      })
    },
    agents: {
      registration: () => ({ definition: { capabilities: { rewind: true } } })
    },
    journalDatabase: { readers: { database: vi.fn() }, maintain: vi.fn() },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
  } as unknown as StructuredAgentSessionHostDeps

  return createStructuredAgentSessionRewindCheckpoints(() => ({
    deps,
    sessions: new Map(),
    runtimeState: { hasDeliveryWork: () => false },
    clientDelivery: { childWorkOpen: () => false },
    now: () => 1_000
  }))
}

describe('createStructuredAgentSessionRewindCheckpoints', () => {
  it('launches git baseline capture concurrently after clearing restore fence and drains it before rewind operations', async () => {
    const captureGate = Promise.withResolvers<void>()
    const order: string[] = []
    vi.spyOn(RewindCheckpointService.prototype, 'captureTurnBaseline').mockImplementation(
      async () => {
        order.push('capture-start')
        await captureGate.promise
        order.push('capture-end')
      }
    )
    const checkSpy = vi
      .spyOn(RewindCheckpointService.prototype, 'checkRewindCheckpoint')
      .mockImplementation(async () => {
        order.push('check')
        return { canRestoreFiles: true }
      })

    const checkpoints = makeHostFixture()

    // captureTurnBaseline returns immediately without waiting for git snapshot completion.
    await checkpoints.captureTurnBaseline('sess-1', 'msg-1')
    await vi.waitFor(() => expect(order).toEqual(['capture-start']))

    // Rewind check waits for the in-flight capture before reading checkpoint state.
    let checkSettled = false
    const checkPromise = checkpoints.checkRewindCheckpoint('sess-1', 'item-1').then((res) => {
      checkSettled = true
      return res
    })
    await Promise.resolve()
    await Promise.resolve()
    expect(checkSettled).toBe(false)
    expect(checkSpy).not.toHaveBeenCalled()

    captureGate.resolve()
    await expect(checkPromise).resolves.toEqual({ canRestoreFiles: true })
    expect(order).toEqual(['capture-start', 'capture-end', 'check'])
  })

  it('synchronously enforces the workspace restore fence and propagates timeout before returning', async () => {
    const hasActiveRestore = vi
      .spyOn(WorkspaceLockMap.prototype, 'hasActiveRestore')
      .mockReturnValue(false)
    const waitForActiveRestore = vi
      .spyOn(WorkspaceLockMap.prototype, 'waitForActiveRestore')
      .mockRejectedValue(new WorkspaceRestoreWaitTimeoutError())
    vi.spyOn(RewindCheckpointService.prototype, 'captureTurnBaseline').mockResolvedValue(undefined)

    const checkpoints = makeHostFixture()
    // Materialize the lazy service instance with one non-restore call.
    await checkpoints.captureTurnBaseline('sess-1', 'msg-1')
    await vi.waitFor(() =>
      expect(RewindCheckpointService.prototype.captureTurnBaseline).toHaveBeenCalled()
    )

    hasActiveRestore.mockReturnValue(true)
    await expect(checkpoints.captureTurnBaseline('sess-1', 'msg-2')).rejects.toBeInstanceOf(
      WorkspaceRestoreWaitTimeoutError
    )
    expect(waitForActiveRestore).toHaveBeenCalledTimes(1)
  })
})
