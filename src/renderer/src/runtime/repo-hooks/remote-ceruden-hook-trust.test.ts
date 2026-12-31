import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersistedTrustedCerudenHooks } from '../../../../shared/workspace-setup/ceruden-yaml-hook-types'
import { RuntimeRpcCallError } from '../rpc/calls/runtime-rpc-result'

const callRuntimeRpcMock = vi.fn()

vi.mock('../rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: (...args: unknown[]) => callRuntimeRpcMock(...args)
}))

import {
  mutatePairedHostCerudenHookTrust,
  readPairedHostCerudenHookTrust,
  subscribePairedHostCerudenHookTrust
} from './remote-ceruden-hook-trust'

describe('paired host ceruden.yaml hook trust concurrency invariants', () => {
  beforeEach(() => {
    callRuntimeRpcMock.mockReset()
  })

  it('serializes concurrent legacy fallback writes so neither mutation clobbers the other', async () => {
    let serverTrust: PersistedTrustedCerudenHooks = {}
    const firstGetGate = Promise.withResolvers<void>()
    let firstGetReached = false
    let getCount = 0

    callRuntimeRpcMock.mockImplementation(
      async (
        target: { kind: 'environment'; environmentId: string },
        method: string,
        params: unknown
      ) => {
        if (method === 'ui.mutateCerudenHookTrust') {
          throw new RuntimeRpcCallError(
            {
              id: 'req-1',
              ok: false,
              error: { code: 'method_not_found', message: 'Unknown method' }
            },
            target
          )
        }
        if (method === 'ui.get') {
          getCount += 1
          const snapshot = { ...serverTrust }
          if (getCount === 1) {
            firstGetReached = true
            await firstGetGate.promise
          }
          return { ui: { trustedCerudenHooks: snapshot } }
        }
        if (method === 'ui.set') {
          if (
            typeof params !== 'object' ||
            params === null ||
            !('trustedCerudenHooks' in params) ||
            typeof params.trustedCerudenHooks !== 'object' ||
            params.trustedCerudenHooks === null
          ) {
            throw new Error('Missing trustedCerudenHooks payload')
          }
          serverTrust = { ...params.trustedCerudenHooks }
          return { ui: { trustedCerudenHooks: serverTrust } }
        }
        throw new Error(`Unexpected method: ${method}`)
      }
    )

    const hostId = 'runtime:env-serialize' as const
    const writeA = mutatePairedHostCerudenHookTrust(hostId, {
      action: 'alwaysTrust',
      repoId: 'repo-a'
    })
    const writeB = mutatePairedHostCerudenHookTrust(hostId, {
      action: 'alwaysTrust',
      repoId: 'repo-b'
    })

    await vi.waitFor(() => {
      expect(firstGetReached).toBe(true)
    })
    firstGetGate.resolve()

    await Promise.all([writeA, writeB])
    expect(Object.keys(serverTrust).toSorted()).toEqual(['repo-a', 'repo-b'])
  })

  it('prevents an in-flight read started before a write from overwriting fresh written state', async () => {
    const staleReadGate = Promise.withResolvers<unknown>()
    let staleReadStarted = false
    const freshTrust: PersistedTrustedCerudenHooks = { 'repo-x': { all: { approvedAt: 42 } } }

    callRuntimeRpcMock.mockImplementation(async (_target: unknown, method: string) => {
      if (method === 'ui.get') {
        staleReadStarted = true
        return await staleReadGate.promise
      }
      if (method === 'ui.mutateCerudenHookTrust') {
        return { ui: { trustedCerudenHooks: freshTrust } }
      }
      throw new Error(`Unexpected method: ${method}`)
    })

    const hostId = 'runtime:env-stale-read' as const
    const observed: PersistedTrustedCerudenHooks[] = []
    const unsubscribe = subscribePairedHostCerudenHookTrust(hostId, (trust) => {
      observed.push(trust)
    })

    const staleReadPromise = readPairedHostCerudenHookTrust(hostId, { background: true })
    await vi.waitFor(() => {
      expect(staleReadStarted).toBe(true)
    })

    // Write finishes while the earlier ui.get is still in flight.
    await mutatePairedHostCerudenHookTrust(hostId, { action: 'alwaysTrust', repoId: 'repo-x' })
    staleReadGate.resolve({ ui: { trustedCerudenHooks: {} } })

    const readResult = await staleReadPromise
    unsubscribe()

    expect(readResult).toEqual(freshTrust)
    expect(observed).toEqual([freshTrust])
  })
})
