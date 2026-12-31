import { expect, it } from 'vitest'
import { createLivePageQueue, type LivePageDelivery } from './live-page-queue'
import type { PageRecordingEntry } from './page-recording-timeline'

const phrase = (id: string): PageRecordingEntry => ({ id, at: 0, kind: 'phrase', text: id })

it('delivers every entry exactly once through retries, slow sends and lost confirmations', async () => {
  const batches: string[][] = []
  const settle: ((outcome: LivePageDelivery) => void)[] = []
  const queue = createLivePageQueue((batch) => {
    batches.push(batch.map((entry) => entry.id))
    return new Promise((resolve) => settle.push(resolve))
  })
  const [a, b, c] = [phrase('a'), phrase('b'), phrase('c')]
  const at = (now: number, speaking = false, ending = false) => ({ now, speaking, ending })

  expect(queue.pump([a], at(0))).toBeNull()
  expect(queue.pump([a], at(5_000, true))).toBeNull()
  const refused = queue.pump([a], at(5_000))
  expect(queue.pump([a, b], at(9_000, false, true))).toBeNull()
  settle[0]('later')
  await refused

  expect(queue.pump([a, b], at(7_999, false, true))).toBeNull()
  const unsure = queue.pump([a, b], at(11_000))
  settle[1]('unconfirmed')
  await unsure

  const last = queue.pump([a, b, c], at(11_001, true, true))
  settle[2]('sent')
  await last
  expect(queue.pump([a, b, c], at(60_000, false, true))).toBeNull()
  expect(batches).toEqual([['a'], ['a', 'b'], ['c']])
})
