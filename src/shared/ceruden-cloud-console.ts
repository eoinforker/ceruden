// The Ceruden web console, where team and admin settings are managed. The desktop only links to it;
// main opens the page in the system browser through a single-use ticket URL from auth.
import type { CerudenProfileAuthStatus } from './ceruden-profiles/ceruden-profiles'

/** The capability auth sets for accounts that can use the web console. */
export const CERUDEN_CLOUD_CONSOLE_CAPABILITY = 'billing'

const CERUDEN_CLOUD_CONSOLE_SECTIONS = ['home'] as const
export type CerudenCloudConsoleSection = (typeof CERUDEN_CLOUD_CONSOLE_SECTIONS)[number]

export type CerudenCloudConsoleOpenArgs = { section: CerudenCloudConsoleSection }

export type CerudenCloudConsoleOpenResult =
  /** `ticketError`: a signed-in desktop's ticket failed or pointed off the allowed origins. */
  | { status: 'opened'; signedIn: boolean; ticketError?: 'failed' | 'rejected' }
  | { status: 'unconfigured' }
  | { status: 'failed'; error: string }

export function isCerudenCloudConsoleSection(value: unknown): value is CerudenCloudConsoleSection {
  return CERUDEN_CLOUD_CONSOLE_SECTIONS.some((section) => section === value)
}

/** UI only: the console re-checks access server side. */
export function isCerudenCloudConsoleAvailable(auth: CerudenProfileAuthStatus | null): boolean {
  return (
    auth?.state === 'connected' &&
    auth.capabilities?.flags[CERUDEN_CLOUD_CONSOLE_CAPABILITY] === true
  )
}
