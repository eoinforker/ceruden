/** A Show and tell recording, which keeps each phrase instead of typing it anywhere. */
export type DictationRecordingTarget = {
  kind: 'recording'
  /** False once the recording is gone, so the words go to the clipboard. */
  addPhrase: (text: string) => boolean
}

let claimed: DictationRecordingTarget | null = null

/** While claimed, dictation goes to the recording whatever has focus. */
export function claimDictationForRecording(target: DictationRecordingTarget): () => void {
  claimed = target
  return () => {
    if (claimed === target) {
      claimed = null
    }
  }
}

export function claimedRecordingTarget(): DictationRecordingTarget | null {
  return claimed
}
