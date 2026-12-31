import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import type { DictationLiveText } from '@/store/slices/dictation/dictation'
import {
  createRecordingPhraseTracker,
  type RecordingPhraseTracker,
  type TimedPhrase
} from '../../../../../shared/browser/page-recording/recording-phrase-tracker'

/** Follows the live words, because finished text can hold several phrases and lands well after them. */
export function startRecordingPhraseClock(): Pick<
  RecordingPhraseTracker,
  'speaking' | 'drain' | 'unlisted'
> & {
  take: (text: string, speechOver: boolean) => TimedPhrase[]
  stop: () => void
} {
  const tracker = createRecordingPhraseTracker(Date.now())
  const note = ({ tentative, speechPending }: DictationLiveText): void =>
    tracker.note({ tentative, speechPending }, Date.now())
  note(useAppStore.getState().liveText)
  return {
    speaking: tracker.speaking,
    drain: tracker.drain,
    unlisted: tracker.unlisted,
    take: (text, speechOver) => tracker.take(text, speechOver, Date.now()),
    stop: subscribeAppStoreKeys(['liveText'], () => note(useAppStore.getState().liveText))
  }
}
