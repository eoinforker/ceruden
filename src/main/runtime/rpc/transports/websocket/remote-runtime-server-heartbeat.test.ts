import { afterEach, expect, it, vi } from 'vitest'
import type { WebSocket } from 'ws'
import { RemoteRuntimeServerHeartbeat } from './remote-runtime-server-heartbeat'

afterEach(() => {
  vi.useRealTimers()
})

it('stays dormant with zero clients, arms on track(), and pauses again once clients disconnect', () => {
  vi.useFakeTimers()
  const clients = new Set<WebSocket>()
  const getClients = vi.fn(() => clients)
  const heartbeat = new RemoteRuntimeServerHeartbeat(10_000)

  heartbeat.start(getClients)
  expect(getClients).toHaveBeenCalledTimes(1)

  vi.advanceTimersByTime(60_000)
  expect(getClients).toHaveBeenCalledTimes(1)

  const ping = vi.fn()
  const terminate = vi.fn()
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal WebSocket stub for heartbeat test.
  const socket = { ping, terminate } as unknown as WebSocket
  clients.add(socket)
  heartbeat.track(socket)
  heartbeat.noteAlive(socket)

  vi.advanceTimersByTime(10_000)
  expect(ping).toHaveBeenCalledTimes(1)

  clients.delete(socket)
  vi.advanceTimersByTime(10_000)
  const callsAfterEmptySweep = getClients.mock.calls.length

  vi.advanceTimersByTime(60_000)
  expect(getClients).toHaveBeenCalledTimes(callsAfterEmptySweep)

  heartbeat.stop()
})
