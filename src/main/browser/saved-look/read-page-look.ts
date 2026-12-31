import type { WebContents } from 'electron'
import { MAX_MEASUREMENTS_LENGTH } from '../../../shared/browser/saved-look/page-measurements'
import { READ_PAGE_LOOK_SCRIPT } from '../../../shared/browser/saved-look/read-page-look-script'
import { errorMessage } from '../../../shared/errors/error-message'

// A world of its own, so a page cannot answer for its own measurements.
const SAVED_LOOK_WORLD_ID = 1_213
const READ_TIMEOUT_MS = 15_000

export async function readPageLook(guest: WebContents): Promise<string | null> {
  let timer: NodeJS.Timeout | undefined
  try {
    const reply: unknown = await Promise.race([
      guest.executeJavaScriptInIsolatedWorld(SAVED_LOOK_WORLD_ID, [
        { code: READ_PAGE_LOOK_SCRIPT }
      ]),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS)
      })
    ])
    return typeof reply === 'string' && reply.length <= MAX_MEASUREMENTS_LENGTH ? reply : null
  } catch (error) {
    console.warn('[saved-look] could not read the page', errorMessage(error))
    return null
  } finally {
    clearTimeout(timer)
  }
}
