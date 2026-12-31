import type { BrowserBackend } from '../../browser/browser-backend'

/** Offscreen pages without the browser hub in memory until the first page opens; no pages exist before that. */
export function lazyOffscreenBrowserBackend(load: () => Promise<BrowserBackend>): BrowserBackend {
  let backend: BrowserBackend | null = null
  let loading: Promise<BrowserBackend> | null = null
  let shuttingDown = false
  const loaded = (): Promise<BrowserBackend> => {
    loading ??= load().then(
      (next) => (backend = next),
      (error: unknown) => {
        loading = null
        throw error
      }
    )
    return loading
  }
  return {
    async createTab(params) {
      if (shuttingDown) {
        throw new Error('Offscreen browser backend is shutting down')
      }
      return (await loaded()).createTab(params)
    },
    // A close must follow a create that is still loading the hub.
    closeTab: async (browserPageId) => (await loading)?.closeTab(browserPageId),
    setTabProfile: async (browserPageId, profileId) =>
      (await loaded()).setTabProfile(browserPageId, profileId),
    ownsTab: (browserPageId) => backend?.ownsTab(browserPageId) ?? false,
    pageIdsInProfile: (profileId) => backend?.pageIdsInProfile?.(profileId) ?? [],
    async destroyAll() {
      shuttingDown = true
      await (await loading?.catch(() => null))?.destroyAll?.()
    }
  }
}
