import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import type { BrowserScreencastResult } from '../../../../shared/browser/runtime/runtime-browser-contracts'
import {
  BrowserScreencastOpcode,
  encodeBrowserScreencastFrame
} from '../../../../shared/browser/screencast/browser-screencast-protocol'
import { Screencast } from '../../../../shared/rpc-contract/browser/browser-screencast-params'
import type { CdpPointerState } from '../../../browser/cdp/input/cdp-pointer-input'
import { readFrameMetadata } from '../../../browser/cdp/screencast/browser-screencast-frame-metadata'
import type { BrowserScreencastStartResult } from '../../../runtime/browser/screencast/browser-screencast-contracts'
import { registerBrowserScreencastFrameCredit } from '../../../runtime/browser/screencast/browser-screencast-frame-credit'
import { mintBrowserScreencastSubscriptionId } from '../../../runtime/browser/screencast/browser-screencast-subscription-id'
import { SCREENCAST_PENDING_FRAME_RETRY_MS } from '../../../runtime/browser/screencast/browser-screencast-subscriber-frame-delivery'
import type { RpcBinarySender } from '../../../runtime/rpc/transports/rpc-binary-sender'
import { createLivePointer } from './external-chromium-live-input'
import {
  openExternalChromiumLivePage,
  type ExternalChromiumLivePage
} from './external-chromium-live-page'

const DEFAULT_QUALITY = 80
const POINTER_READ_INTERVAL_MS = 80
const FrameEvent = lazyZodSchema(() =>
  z.object({ data: z.string(), metadata: z.unknown(), sessionId: z.number() })
)
const DialogEvent = lazyZodSchema(() =>
  z.object({ type: z.string(), message: z.string(), defaultPrompt: z.string().optional() })
)
const PointerRead = lazyZodSchema(() =>
  z.object({ result: z.object({ value: z.tuple([z.string(), z.string()]) }) })
)

export type ExternalChromiumStreamOptions = {
  sendBinary: RpcBinarySender
  emit?: (event: BrowserScreencastResult) => void
  pairedDeviceId?: string
}

/** A page someone is watching: their pointer and keys take its connection instead of the helper's. */
export type WatchedExternalChromiumPage = {
  live: ExternalChromiumLivePage
  pointer: CdpPointerState
  pointerMoved: () => void
}

type Frame = { bytes: Uint8Array; seq: number; chromeAck: number }

export async function startExternalChromiumScreencast(input: {
  cdpUrl: string
  targetId: string
  publicPageId: string
  tab: BrowserScreencastStartResult['ready']['tab']
  params: Record<string, unknown>
  stream: ExternalChromiumStreamOptions
  onPopup: () => void
}): Promise<{ result: BrowserScreencastStartResult; watched: WatchedExternalChromiumPage }> {
  const { stream, publicPageId } = input
  const options = Screencast.parse(input.params)
  const subscriptionId = mintBrowserScreencastSubscriptionId(publicPageId, randomUUID())
  const waitsForAcks = options.frameAck === 1
  let open = false
  let seq = 0
  let held: Frame | null = null
  let sent: Frame[] = []
  let retry: ReturnType<typeof setTimeout> | null = null
  let pointerRead: ReturnType<typeof setTimeout> | null = null
  let shownPointer = ''
  let dialogOpen = false

  const acknowledge = (frame: Frame): void => {
    void live.send('Page.screencastFrameAck', { sessionId: frame.chromeAck }).catch(() => {})
  }
  // Chrome holds the next frame until this one is acknowledged, so a slow viewer only sees fewer.
  const deliver = (): void => {
    if (!held || !open) {
      return
    }
    const outcome = stream.sendBinary(held.bytes, { dropWhenBacklogged: true })
    if (outcome === false || outcome === 'backlogged') {
      retry ??= setTimeout(() => {
        retry = null
        deliver()
      }, SCREENCAST_PENDING_FRAME_RETRY_MS)
      return
    }
    if (waitsForAcks) {
      sent.push(held)
    } else {
      acknowledge(held)
    }
    held = null
  }
  const onEvent = (method: string, params: Record<string, unknown>): void => {
    if (method === 'Page.screencastFrame') {
      const event = FrameEvent.safeParse(params)
      if (!event.success) {
        return
      }
      if (held) {
        acknowledge(held)
      }
      seq += 1
      held = {
        seq,
        chromeAck: event.data.sessionId,
        bytes: encodeBrowserScreencastFrame({
          opcode: BrowserScreencastOpcode.Frame,
          seq,
          format: options.format,
          metadata: {
            ...readFrameMetadata(event.data.metadata),
            ...(options.viewportWidth ? { deviceWidth: options.viewportWidth } : {}),
            ...(options.viewportHeight ? { deviceHeight: options.viewportHeight } : {})
          },
          image: Buffer.from(event.data.data, 'base64')
        })
      }
      deliver()
    } else if (method === 'Page.javascriptDialogOpening') {
      dialogOpen = true
      const dialog = DialogEvent.safeParse(params)
      if (dialog.success) {
        const { type, message, defaultPrompt } = dialog.data
        stream.emit?.({
          type: 'dialog',
          dialogType: type,
          message,
          defaultPromptText: defaultPrompt ?? ''
        })
      }
    } else if (method === 'Page.windowOpen') {
      input.onPopup()
    } else if (method === 'Page.javascriptDialogClosed') {
      dialogOpen = false
      stream.emit?.({ type: 'dialogClosed' })
    }
  }

  const live = await openExternalChromiumLivePage(input.cdpUrl, input.targetId, onEvent)
  const releaseCredit = waitsForAcks
    ? registerBrowserScreencastFrameCredit(subscriptionId, stream.pairedDeviceId, {
        canSend: () => true,
        recordSent: () => {},
        acknowledge: (acked) => {
          // Every one is owed to Chrome: it stops sending once too many go unanswered.
          sent.filter((frame) => frame.seq <= acked).forEach(acknowledge)
          sent = sent.filter((frame) => frame.seq > acked)
        },
        dispose: () => {}
      })
    : null
  const pointer = createLivePointer()

  const readPointer = async (): Promise<void> => {
    const { x, y } = pointer
    const read = PointerRead.safeParse(
      await live.send('Runtime.evaluate', {
        returnByValue: true,
        expression: pointerExpression(x, y)
      })
    )
    if (read.success && read.data.result.value.join('\n') !== shownPointer) {
      const [cursor, targetUrl] = read.data.result.value
      shownPointer = read.data.result.value.join('\n')
      stream.emit?.({ type: 'pointer', cursor, targetUrl })
    }
  }
  const pointerMoved = (): void => {
    if (options.pointerEvents !== 1 || pointerRead) {
      return
    }
    pointerRead = setTimeout(() => {
      pointerRead = null
      void readPointer().catch(() => {})
    }, POINTER_READ_INTERVAL_MS)
  }

  const stop = (): void => {
    // A question nobody can see any more would freeze the page for good.
    if (dialogOpen) {
      void live.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {})
    }
    live.close()
  }
  const done = live.closed.then(() => {
    open = false
    held = null
    releaseCredit?.()
    if (retry) {
      clearTimeout(retry)
    }
    if (pointerRead) {
      clearTimeout(pointerRead)
    }
  })
  try {
    await showPage(live, options)
  } catch (error) {
    live.close()
    throw error
  }
  return {
    watched: { live, pointer, pointerMoved },
    result: {
      subscriptionId,
      ready: {
        type: 'ready',
        subscriptionId,
        browserPageId: publicPageId,
        format: options.format,
        tab: input.tab,
        ...(waitsForAcks ? { frameAck: true } : {}),
        ...(options.pointerEvents === 1 ? { pointer: { cursor: 'default', targetUrl: '' } } : {})
      },
      flushPendingFrame: () => {
        open = true
        deliver()
      },
      startViewerEvents: () => {},
      session: { done, stop, updateViewport: async () => {} }
    }
  }
}

async function showPage(
  live: ExternalChromiumLivePage,
  options: z.infer<typeof Screencast>
): Promise<void> {
  const { viewportWidth: width, viewportHeight: height } = options
  await live.send('Page.enable')
  if (width && height) {
    // No `scale`: it would sharpen the stream but move every click on the page, agents' included.
    await live.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: options.deviceScaleFactor ?? 1,
      mobile: options.mobile === true
    })
    await live.send('Emulation.setVisibleSize', { width, height })
  }
  await live.send('Emulation.setFocusEmulationEnabled', { enabled: true })
  await live.send('Page.startScreencast', {
    format: options.format,
    quality: options.quality ?? DEFAULT_QUALITY,
    ...(options.maxWidth ? { maxWidth: options.maxWidth } : {}),
    ...(options.maxHeight ? { maxHeight: options.maxHeight } : {}),
    everyNthFrame: options.everyNthFrame ?? 1
  })
}

function pointerExpression(x: number, y: number): string {
  return `(() => {
  let at = document.elementFromPoint(${x}, ${y});
  while (at && at.shadowRoot) {
    const inner = at.shadowRoot.elementFromPoint(${x}, ${y});
    if (!inner || inner === at) break;
    at = inner;
  }
  if (!at) return ['default', ''];
  const link = at.closest('a[href]');
  let cursor = getComputedStyle(at).cursor;
  if (cursor === 'auto') {
    const field = at.closest('input, textarea, [contenteditable=""], [contenteditable="true"]');
    const typed = field && !/^(button|submit|reset|checkbox|radio|range|color|file|image)$/.test(field.type || '');
    cursor = link ? 'pointer' : typed ? 'text' : 'default';
  }
  return [cursor, link ? String(link.href) : ''];
})()`
}
