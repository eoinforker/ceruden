import type { CerudenCloudSignInProgress } from '../../../shared/ceruden-profiles/ceruden-profiles'

type ProgressListener = (progress: CerudenCloudSignInProgress | null) => void

// Only the newest attempt owns progress; late updates from older attempts are ignored.
let current: { attempt: number; link: string | null; cancel: () => void } | null = null
const listeners = new Set<ProgressListener>()

function snapshot(): CerudenCloudSignInProgress | null {
  return current ? { link: current.link } : null
}

function update(next: typeof current): void {
  current = next
  const progress = snapshot()
  for (const listener of listeners) {
    try {
      listener(progress)
    } catch (error) {
      console.warn('[ceruden-profiles] Sign-in progress listener failed:', error)
    }
  }
}

export function getCerudenCloudSignInProgress(): CerudenCloudSignInProgress | null {
  return snapshot()
}

export function onCerudenCloudSignInProgressChanged(listener: ProgressListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function startCerudenCloudSignInProgress(attempt: number, cancel: () => void): void {
  update({ attempt, link: null, cancel })
}

export function setCerudenCloudSignInLink(attempt: number, link: string | null): void {
  if (current?.attempt === attempt && current.link !== link) {
    update({ ...current, link })
  }
}

export function endCerudenCloudSignInProgress(attempt?: number): void {
  if (current && (attempt === undefined || current.attempt === attempt)) {
    update(null)
  }
}

export function cancelCerudenCloudSignIn(): void {
  current?.cancel()
}
