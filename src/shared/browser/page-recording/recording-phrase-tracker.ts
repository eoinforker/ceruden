export type TimedPhrase = { at: number; text: string }

type LiveWords = { tentative: string; speechPending: boolean }

/** A phrase heard so far. `words` stays null until its own text has shown up. */
type HeardPhrase = { at: number; words: string[] | null; handedOver: boolean }

const BOUNDARY_SLACK_WORDS = 3

const splitWords = (text: string): string[] => text.split(/\s+/).filter(Boolean)

/** Finished text is decoded again as a whole, so counts can drift by a word or two; prefer a sentence end nearby. */
function boundaryNear(words: readonly string[], expected: number): number {
  for (let slack = 0; slack <= BOUNDARY_SLACK_WORDS; slack++) {
    for (const at of [expected - slack, expected + slack]) {
      if (at > 0 && at < words.length && /[.!?。！？]["'”’)]*$/.test(words[at - 1])) {
        return at
      }
    }
  }
  return Math.min(expected, words.length)
}

export type RecordingPhraseTracker = {
  note: (live: LiveWords, now: number) => void
  /** Whether something is being said right now. */
  speaking: () => boolean
  /** Phrases that are over, without waiting for their finished text; `take` then leaves them out. */
  drain: () => TimedPhrase[]
  /** The live words `drain` has not handed over yet. */
  unlisted: (tentative: string) => string
  /** `speechOver`: nothing is still being said, so the text covers every phrase heard. */
  take: (text: string, speechOver: boolean, now: number) => TimedPhrase[]
}

/** Gives each phrase in finished text the time it was started. */
export function createRecordingPhraseTracker(startedAt: number): RecordingPhraseTracker {
  let previousEnd = startedAt
  let phrases: HeardPhrase[] = []
  let last: LiveWords = { tentative: '', speechPending: false }

  return {
    note(live, now) {
      const open = phrases.at(-1)
      const startsWithText = !last.tentative && !!live.tentative && !phrases.length
      if ((live.speechPending && !last.speechPending) || startsWithText) {
        phrases.push({ at: now, words: null, handedOver: false })
      } else if (last.speechPending && !live.speechPending && open?.words === null) {
        const counted = phrases.reduce((total, phrase) => total + (phrase.words?.length ?? 0), 0)
        const words = splitWords(live.tentative).slice(counted)
        if (words.length > 0) {
          open.words = words
        } else {
          // A cough: speech was heard but no words came of it.
          phrases.pop()
        }
      }
      last = live
    },
    speaking: () => last.speechPending,
    drain() {
      const ready: TimedPhrase[] = []
      for (const phrase of phrases) {
        if (phrase.words && !phrase.handedOver) {
          phrase.handedOver = true
          ready.push({ at: phrase.at, text: phrase.words.join(' ') })
        }
      }
      return ready
    },
    unlisted(tentative) {
      const listed = phrases.reduce(
        (total, phrase) => total + (phrase.handedOver ? (phrase.words?.length ?? 0) : 0),
        0
      )
      return splitWords(tentative).slice(listed).join(' ')
    },
    take(text, speechOver, now) {
      const finished = phrases.filter((phrase) => phrase.words !== null)
      const covered = speechOver || finished.length === 0 ? phrases : finished
      phrases = phrases.filter((phrase) => !covered.includes(phrase))
      const fallbackStart = previousEnd
      previousEnd = now
      // A cloud model reports nothing until the end; its one phrase covers everything since the last.
      if (covered.length === 0) {
        return [{ at: fallbackStart, text }]
      }
      const words = splitWords(text)
      const result: TimedPhrase[] = []
      let from = 0
      covered.forEach((phrase, index) => {
        const isLast = index === covered.length - 1
        const end =
          phrase.words === null || (isLast && !phrase.handedOver)
            ? words.length
            : Math.max(from, boundaryNear(words, from + phrase.words.length))
        if (end > from && !phrase.handedOver) {
          result.push({ at: phrase.at, text: words.slice(from, end).join(' ') })
        }
        from = end
      })
      // Words past an already handed over phrase: more than decoding drift means they were never seen.
      if (words.length - from > BOUNDARY_SLACK_WORDS) {
        result.push({ at: covered.at(-1)?.at ?? now, text: words.slice(from).join(' ') })
      }
      return result
    }
  }
}
