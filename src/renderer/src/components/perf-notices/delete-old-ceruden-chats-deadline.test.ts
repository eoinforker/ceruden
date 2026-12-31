import { afterEach, expect, it, vi } from 'vitest'
import { requestOldCerudenChatDeletion } from './DeleteOldCerudenChatsDialog'
import type { OldCerudenChatsDeletion } from '../../../../shared/workspace-cleanup/old-ceruden-chats'

const settings = vi.hoisted(() => ({ deleteCerudenChatsWithWorkspace: true }))
vi.mock('@/store/index', () => ({ useAppStore: { getState: () => ({ settings }) } }))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  settings.deleteCerudenChatsWithWorkspace = true
})

it('keeps the outcome uncertain when the setting write outlasts the renderer deadline', async () => {
  vi.useFakeTimers()
  settings.deleteCerudenChatsWithWorkspace = false
  const reply = Promise.withResolvers<{ ok: true; result: OldCerudenChatsDeletion }>()
  vi.stubGlobal('window', { api: { runtime: { call: () => reply.promise } } })
  const result = requestOldCerudenChatDeletion('preview')
  await vi.advanceTimersByTimeAsync(600_000)
  settings.deleteCerudenChatsWithWorkspace = true
  reply.resolve({ ok: true, result: { status: 'done', deleted: 1, bytes: 1024, left: 0 } })
  expect(await result).toEqual({ status: 'reply-unknown' })
})

it('reports uncertainty when the host reply is missing even with the setting on', async () => {
  vi.useFakeTimers()
  const reply = Promise.withResolvers<{ ok: true; result: OldCerudenChatsDeletion }>()
  vi.stubGlobal('window', { api: { runtime: { call: () => reply.promise } } })
  const result = requestOldCerudenChatDeletion('preview')
  await vi.advanceTimersByTimeAsync(600_000)
  expect(await result).toEqual({ status: 'reply-unknown' })
  reply.resolve({ ok: true, result: { status: 'done', deleted: 1, bytes: 1024, left: 0 } })
})
