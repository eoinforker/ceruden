import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type { QueuedCommand } from '../../../../../../shared/command-queue/command-queue'
import { CommandQueueList } from './CommandQueueList'

const NOW = 1_800_000_000_000
const command = (
  id: string,
  text: string,
  folder: string,
  queued: number,
  started?: number
): QueuedCommand => ({
  id,
  pid: 1,
  command: text,
  folder,
  lane: folder,
  queuedAt: NOW - queued * 60_000,
  ...(started === undefined ? {} : { startedAt: NOW - started * 60_000 })
})

export const Busy = defineFixture({
  width: 420,
  render: () => (
    <CommandQueueList
      now={NOW}
      onStop={() => undefined}
      view={{
        running: [
          command('1', 'pnpm test', '/work/storefront', 5, 4),
          command('2', 'cargo build --release --workspace', '/work/billing-api', 1, 0)
        ],
        waiting: [
          command(
            '3',
            'pnpm build && pnpm exec playwright test --grep checkout',
            '/work/storefront',
            1
          )
        ],
        atOnce: 2,
        chosen: false
      }}
    />
  )
})
