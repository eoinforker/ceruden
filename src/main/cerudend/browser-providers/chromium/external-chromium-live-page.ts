import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { BrowserError } from '../../../browser/browser-error'
import type { CdpCommandSender } from '../../../browser/cdp/debugger/cdp-command-sender'
import { cdpCaller, openSocket } from './external-chromium-page-cdp'

const AttachedSession = lazyZodSchema(() => z.object({ sessionId: z.string() }))

export type ExternalChromiumLivePage = {
  send: CdpCommandSender
  /** Resolves once the page or its browser is gone, or `close` was called. */
  closed: Promise<void>
  close: () => void
}

/** A page's own CDP session, kept open while someone watches it, beside the helper's connection. */
export async function openExternalChromiumLivePage(
  cdpUrl: string,
  targetId: string,
  onEvent: (method: string, params: Record<string, unknown>) => void
): Promise<ExternalChromiumLivePage> {
  const socket = await openSocket(cdpUrl, undefined)
  const closed = new Promise<void>((resolve) => socket.once('close', () => resolve()))
  let ownSession: string | null = null
  const { call } = cdpCaller(socket, undefined, (event) => {
    if (event.method === 'Target.detachedFromTarget') {
      if (event.params.sessionId === ownSession) {
        socket.close()
      }
    } else if (event.sessionId !== undefined && event.sessionId === ownSession) {
      onEvent(event.method, event.params)
    }
  })
  try {
    const { sessionId } = AttachedSession.parse(
      await call('Target.attachToTarget', { targetId, flatten: true })
    )
    ownSession = sessionId
  } catch (error) {
    socket.terminate()
    throw error
  }
  const session = ownSession
  return {
    send: (method, params) =>
      session
        ? call(method, params, session)
        : Promise.reject(new BrowserError('browser_error', 'Browser page is not attached.')),
    closed,
    close: () => socket.close()
  }
}
