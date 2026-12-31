import type { PageRecordingEntry } from './page-recording-timeline'

/** `unconfirmed`: it may have arrived, so it must not go again. `later`: it did not. */
export type LivePageDelivery = 'sent' | 'unconfirmed' | 'later' | 'gone'

/** Wait for a pause, so one message holds a whole thought. */
const PAUSE_MS = 1_200
/** Someone who only clicked may be about to say why. */
const CLICKS_ONLY_PAUSE_MS = 3_500
/** Steady background noise can sound like endless speech. */
const MAX_HOLD_MS = 20_000
const RETRY_MS = 3_000

export type LivePageQueue = {
  sentIds: () => ReadonlySet<string>
  /** Sends what is due, never the same entry twice. Null when nothing was due. */
  pump: (
    entries: readonly PageRecordingEntry[],
    moment: { now: number; speaking: boolean; ending: boolean }
  ) => Promise<LivePageDelivery> | null
}

export function createLivePageQueue(
  deliver: (batch: PageRecordingEntry[], isFirst: boolean) => Promise<LivePageDelivery>
): LivePageQueue {
  let sent: ReadonlySet<string> = new Set()
  const seenAt = new Map<string, number>()
  let sending = false
  let retryAt = 0

  const send = async (batch: PageRecordingEntry[], now: number): Promise<LivePageDelivery> => {
    sending = true
    try {
      const outcome = await deliver(batch, sent.size === 0)
      if (outcome === 'sent' || outcome === 'unconfirmed') {
        sent = new Set([...sent, ...batch.map((entry) => entry.id)])
      } else {
        retryAt = now + RETRY_MS
      }
      return outcome
    } finally {
      sending = false
    }
  }

  return {
    sentIds: () => sent,
    pump(entries, { now, speaking, ending }) {
      const waiting = entries.filter((entry) => !sent.has(entry.id))
      for (const { id } of waiting) {
        seenAt.set(id, seenAt.get(id) ?? now)
      }
      if (sending || waiting.length === 0 || now < retryAt) {
        return null
      }
      const arrivals = waiting.map((entry) => seenAt.get(entry.id) ?? now)
      const pause = waiting.some((entry) => entry.kind === 'phrase')
        ? PAUSE_MS
        : CLICKS_ONLY_PAUSE_MS
      const paused = !speaking && now - Math.max(...arrivals) >= pause
      const heldTooLong = now - Math.min(...arrivals) >= MAX_HOLD_MS
      return ending || paused || heldTooLong ? send(waiting, now) : null
    }
  }
}
