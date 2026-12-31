import { z } from 'zod'
import { isRecord } from '../../../../shared/agent-status/child-work/agent-status-child-work-value-guards'
import type { BrowserTabInfo } from '../../../../shared/browser/runtime/runtime-browser-contracts'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import type { RuntimeBrowserCommandHost } from '../../../runtime/browser/commands/browser-command-contracts'
import type { BrowserScreencastStartResult } from '../../../runtime/browser/screencast/browser-screencast-contracts'
import type { ExternalChromiumBrowserSession } from './external-chromium-browser-session'
import { runExternalChromiumLiveInput } from './external-chromium-live-input'
import type { ExternalChromiumHeldButtonsState } from './external-chromium-mouse-input'
import {
  startExternalChromiumScreencast,
  type ExternalChromiumStreamOptions,
  type WatchedExternalChromiumPage
} from './external-chromium-screencast'
import type { ExternalChromiumTabRegistry } from './external-chromium-tab-registry'

const AgentBrowserCdpUrl = lazyZodSchema(() => z.object({ cdpUrl: z.string() }))

const NavigationHistory = lazyZodSchema(() =>
  z.object({
    currentIndex: z.number(),
    entries: z.array(z.object({ title: z.string(), url: z.string() }))
  })
)

/** The pages someone is looking at, each with its own connection to the browser. */
export class ExternalChromiumWatchedPages {
  private readonly pages = new Map<string, WatchedExternalChromiumPage>()

  constructor(
    private readonly session: ExternalChromiumBrowserSession,
    private readonly tabs: ExternalChromiumTabRegistry,
    private readonly heldButtons: ExternalChromiumHeldButtonsState
  ) {}

  close(): void {
    for (const { live } of this.pages.values()) {
      live.close()
    }
  }

  /** The page's own title and address; the helper's may be from before it finished loading. */
  async read(publicPageId: string): Promise<{ title: string; url: string } | null> {
    const history = await this.pages
      .get(publicPageId)
      ?.live.send('Page.getNavigationHistory')
      .catch(() => null)
    const read = NavigationHistory.safeParse(history)
    const entry = read.success ? read.data.entries[read.data.currentIndex] : undefined
    return entry ? { title: entry.title, url: entry.url } : null
  }

  /** Never queued: a watcher's pointer must not wait behind a page load. */
  input(method: string, params: unknown): Promise<unknown> | null {
    const pageId = isRecord(params) && typeof params.page === 'string' ? params.page : undefined
    const watched = pageId === undefined ? undefined : this.pages.get(pageId)
    if (!watched || !isRecord(params)) {
      return null
    }
    const { live, pointer } = watched
    if (method === 'browserDialogAccept' || method === 'browserDialogDismiss') {
      const accept = method === 'browserDialogAccept'
      const promptText = typeof params.text === 'string' ? params.text : undefined
      return live.send('Page.handleJavaScriptDialog', { accept, promptText }).then(() => ({
        [accept ? 'accepted' : 'dismissed']: true
      }))
    }
    const sent = runExternalChromiumLiveInput(live.send, pointer, this.heldButtons, method, params)
    if (sent) {
      watched.pointerMoved()
    }
    return sent
  }

  async start(
    host: RuntimeBrowserCommandHost,
    params: Record<string, unknown>,
    stream: ExternalChromiumStreamOptions
  ): Promise<BrowserScreencastStartResult> {
    const page = await this.tabs.resolveTargetPage(host, params)
    const { publicPageId } = page
    const { cdpUrl } = AgentBrowserCdpUrl.parse(await this.session.run(['get', 'cdp-url']))
    const { result, watched } = await startExternalChromiumScreencast({
      cdpUrl,
      targetId: await this.tabs.pageTarget(page),
      publicPageId,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: describePage builds every field BrowserTabInfo requires.
      tab: (await this.tabs.describePage(page)) as BrowserTabInfo,
      params,
      stream,
      onPopup: () => this.tabs.expectPopup(publicPageId)
    })
    this.pages.set(publicPageId, watched)
    void result.session.done.then(() => {
      if (this.pages.get(publicPageId) === watched) {
        this.pages.delete(publicPageId)
      }
    })
    return result
  }
}
