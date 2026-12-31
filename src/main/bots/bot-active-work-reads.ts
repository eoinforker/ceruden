// What a bot's live work is read from: its open items, unless its owner turned items off, and its workers.
import type { BotItem } from '../../shared/bots/bot-items'
import { botItemStaleDays } from '../../shared/bots/bot-item-groups'
import type { BotAgent } from '../../shared/bot-types'
import type { BotWorkerSummary } from '../../shared/bots/bot-work-list'
import { botWorkStyle } from '../../shared/bots/bot-work-style'
import type { CerudenRuntimeService } from '../runtime/ceruden-runtime'
import type { botActiveWorkSection } from './bot-active-work'
import type { BotItemRecord } from './bot-items-schema'
import { type BotItemAccess, botItemListScope } from './bot-item-access'

export type Listed = Pick<BotItemRecord, 'number' | 'lastActivityAt'> &
  Partial<Pick<BotItemRecord, 'snoozedUntil'>>
type Shown = Parameters<typeof botActiveWorkSection>[0][number]

export type BotActiveWorkItemOptions = {
  order?: 'desc' | 'asc'
  activeAtMost?: number
  skipCounts?: boolean
}

export type BotActiveWorkReads<R extends Listed = BotItemRecord> = {
  items: (
    status: 'needs_you' | 'working' | 'waiting' | 'planned',
    limit: number,
    cursor?: { at: number; number: number },
    options?: BotActiveWorkItemOptions
  ) => Promise<{ items: R[]; counts: Partial<Record<BotItem['status'], number>> }>
  views: (items: readonly R[]) => Promise<Shown[]>
  workers: () => Promise<BotWorkerSummary[]>
  staleDays?: number | null
  /** The agent of the turn the section is for, which quotes its titles its own way. */
  agent?: BotAgent
  /** Off: the bot keeps no items, so none are read and the section speaks only of workers. */
  trackItems?: boolean
}

/** What a turn's live work holds: whose items, and whether the bot's workers too. */
export type BotActiveWorkScope = { items: BotItemAccess; workers: boolean }

const scopeKey = ({ items, workers }: BotActiveWorkScope): string =>
  JSON.stringify([items.kind === 'everyone' ? '*' : items.accounts, workers])

/** The runtime's reads for a turn of one of `botId`'s chats, and the cache key they share. */
export function botActiveWorkReads(
  runtime: CerudenRuntimeService,
  botId: string,
  scope: BotActiveWorkScope,
  agent?: BotAgent
): { key: string; reads: BotActiveWorkReads } {
  const people = botItemListScope(scope.items)
  const bot = runtime.bots?.list().find((entry) => entry.id === botId)
  const staleDays = botItemStaleDays(bot?.itemsStale)
  const { trackItems } = botWorkStyle(bot)
  return {
    key: `${botId}\n${scopeKey(scope)}\n${staleDays ?? 'never'}\n${agent ?? ''}\n${trackItems}`,
    reads: {
      items: async (status, limit, cursor, options) =>
        trackItems
          ? runtime.botItems.store().list({
              botId,
              statuses: [status],
              ...people,
              limit,
              ...(cursor ? { cursor } : {}),
              ...(options?.order ? { order: options.order } : {}),
              ...(options?.activeAtMost !== undefined
                ? { activeAtMost: options.activeAtMost }
                : {}),
              ...(options?.skipCounts ? { skipCounts: true } : {})
            })
          : { items: [], counts: {} },
      views: (items) => runtime.botItems.views(items),
      workers: async () => (scope.workers ? runtime.botWork.listActive(botId) : []),
      staleDays,
      agent,
      trackItems
    }
  }
}
