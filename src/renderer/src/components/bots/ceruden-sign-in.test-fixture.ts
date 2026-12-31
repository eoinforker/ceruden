// This window's Ceruden account, signed in or out, for tests and screenshots of what waits on sign-in.
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { CerudenProfileAuthStatus } from '../../../../shared/ceruden-profiles/ceruden-profiles'
import type { NativeChatBotKickoffView } from '../native-chat/native-chat-bot-kickoff-view'

export const CERUDEN_CONNECTED: CerudenProfileAuthStatus = {
  activeProfileId: 'p1',
  configured: true,
  state: 'connected',
  persistence: 'encrypted'
}
export const CERUDEN_SIGNED_OUT: CerudenProfileAuthStatus = { ...CERUDEN_CONNECTED, state: 'local' }

/** Sign in as the browser would finish it: `before` runs, then the window is signed in. */
export function cerudenSignIn(before?: () => unknown): AppState['connectCurrentCerudenProfile'] {
  return async () => {
    await before?.()
    useAppStore.setState({ cerudenProfileAuthStatus: CERUDEN_CONNECTED })
    return { status: 'connected', auth: CERUDEN_CONNECTED, activeProfileId: 'p1', profiles: [] }
  }
}

/** A bot chat that takes every send. */
export function chatTakingSends(
  send: (text: string) => Promise<boolean>
): NativeChatBotKickoffView {
  return {
    live: false,
    send,
    sendBlockedReason: () => undefined,
    bot: null,
    sessionId: 'chat-1',
    firstScreen: null,
    firstKickoffId: null
  }
}
