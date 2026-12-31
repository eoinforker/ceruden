import type { RpcResponse } from '../core'

/** What a chat window on this computer follows over the local socket, with `stream: true`. */
export const LOCAL_CHAT_STREAM_METHODS: ReadonlySet<string> = new Set([
  'agentSession.subscribe',
  'agentSession.subscribeStatus',
  'accounts.subscribe',
  'terminal.subscribe'
])

/** Subscribing returns once registered, so the dispatch is held open until the client leaves or the
 *  stream ends; otherwise the idle timer closes a quiet chat and nothing releases its subscription. */
export async function holdLocalChatStream(
  signal: AbortSignal | undefined,
  dispatch: (observe: (response: RpcResponse) => void) => Promise<void>
): Promise<void> {
  let settle = (): void => {}
  const over = new Promise<void>((resolve) => {
    settle = resolve
  })
  signal?.addEventListener('abort', settle, { once: true })
  if (!signal || signal.aborted) {
    settle()
  }
  await dispatch((response) => {
    if (!response.ok || endsStream(response.result)) {
      settle()
    }
  })
  await over
  signal?.removeEventListener('abort', settle)
}

function endsStream(result: unknown): boolean {
  return typeof result === 'object' && result !== null && 'type' in result && result.type === 'end'
}
