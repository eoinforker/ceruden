import { invalidateBrowserGuestActivity } from '../host-guest/browser-guest-activity'

const openPageIds = new Set<string>()

/** Its page stays loaded: a recording, or one not sent yet, would lose the page it is about. */
export function hasOpenShowAndTell(browserPageId: string): boolean {
  return openPageIds.has(browserPageId)
}

export function holdPageForShowAndTell(browserPageId: string): () => void {
  openPageIds.add(browserPageId)
  invalidateBrowserGuestActivity(browserPageId)
  return () => {
    openPageIds.delete(browserPageId)
    invalidateBrowserGuestActivity(browserPageId)
  }
}
