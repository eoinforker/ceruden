import { parseGitHubPrRefOrLink } from '../../shared/bots/bot-items'

export const PR_WATCH_INACTIVITY_CUTOFF_MS = 3 * 24 * 60 * 60 * 1000

export type BotPrWatchSafetyPause = 'ci_conflict_cap' | 'comment_cap' | 'human_takeover'
/** Null = active; `'merged'|'closed'` = terminal tombstone; `'item_closed'` = closed item pause. */
export type BotPrWatchPauseReason =
  | BotPrWatchSafetyPause
  | 'manual_stop'
  | 'item_closed'
  | 'merged'
  | 'closed'

export type BotPrWatchRecord = {
  botId: string
  prSubject: string
  itemUid: string
  chatId: string
  pausedReason: BotPrWatchPauseReason | null
  ciCycles: number
  commentWakes: number
  headSha: string | null
  awaitingPush: boolean
  draft: boolean | null
  draftCheckedAt: number | null
  ownerEventId: number
  scannedEventId: number
  humanAt: number
  lastEventAt: number
  lastKey: string | null
  createdAt: number
  updatedAt: number
}
export type BotPrWatchPatch = Partial<Omit<BotPrWatchRecord, 'botId' | 'prSubject' | 'createdAt'>>

export const isWatchActive = (w: Pick<BotPrWatchRecord, 'pausedReason'>) => w.pausedReason === null
export const isWatchTerminal = (w: Pick<BotPrWatchRecord, 'pausedReason'>) =>
  w.pausedReason === 'merged' || w.pausedReason === 'closed'
export const isSafetyPause = (r: BotPrWatchPauseReason | null): r is BotPrWatchSafetyPause =>
  r === 'ci_conflict_cap' || r === 'comment_cap' || r === 'human_takeover'

export function normalizePrWatchSubject(raw: string): string | null {
  return parseGitHubPrRefOrLink(raw)?.toLowerCase() ?? null
}
