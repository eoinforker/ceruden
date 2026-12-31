import { z } from 'zod'
import { captureFramesWithCdp } from '../../../browser/cdp/commands/cdp-capture-frames'
import { inspectLayoutWithCdp } from '../../../browser/cdp/commands/cdp-inspect-layout'
import type { CdpCommandSender } from '../../../browser/cdp/debugger/cdp-command-sender'
import type {
  BrowserFramesResult,
  BrowserInspectResult
} from '../../../../shared/browser/runtime/runtime-browser-inspect-contracts'
import { Frames, Inspect } from '../../../../shared/rpc-contract/browser/browser-observation-params'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'

const CapturedFrame = lazyZodSchema(() => z.object({ data: z.string() }))

export function readExternalChromiumPage(
  method: 'browserInspect' | 'browserFrames',
  send: CdpCommandSender,
  url: string,
  params: Record<string, unknown>
): Promise<BrowserFramesResult | BrowserInspectResult> {
  if (method === 'browserInspect') {
    return inspectLayoutWithCdp(send, url, Inspect.parse(params))
  }
  return captureFramesWithCdp(
    send,
    async (shot) => CapturedFrame.parse(await send('Page.captureScreenshot', shot)),
    () => url,
    Frames.parse(params)
  )
}
