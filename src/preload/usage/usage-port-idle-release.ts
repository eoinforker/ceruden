import type { BackendPort } from '../../shared/backend/backend-port-rpc-core'
import { CERUDEN_DESKTOP_CORE_OWNER_IS_BACKEND } from '../../shared/backend/desktop-core-owner-switch'

const USAGE_PORT_IDLE_RELEASE_MS = 1_000

export function adaptRendererPort(port: MessagePort): BackendPort {
  return {
    postMessage: (message) => port.postMessage(message),
    onMessage(listener) {
      const receive = (event: MessageEvent): void => listener(event.data)
      port.addEventListener('message', receive)
      port.start()
      return () => port.removeEventListener('message', receive)
    },
    onClose(listener) {
      port.addEventListener('close', listener)
      return () => port.removeEventListener('close', listener)
    },
    close: () => port.close()
  }
}

/** Releases an idle usage-only renderer MessagePort once no usage views or calls remain. */
export function createUsagePortIdleRelease(args: {
  canRelease: () => boolean
  release: () => void
}): { clear: () => void; schedule: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }
  const schedule = (): void => {
    if (CERUDEN_DESKTOP_CORE_OWNER_IS_BACKEND || !args.canRelease()) {
      return
    }
    clear()
    timer = setTimeout(() => {
      timer = undefined
      if (!CERUDEN_DESKTOP_CORE_OWNER_IS_BACKEND && args.canRelease()) {
        args.release()
      }
    }, USAGE_PORT_IDLE_RELEASE_MS)
  }
  return { clear, schedule }
}
