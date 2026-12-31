import type { BrowserPage } from '../browser/workspaces/browser-workspace-types'
import type { PersistedOpenFile } from './workspace-session-state-types'

export type PureClientDesktopBrowserTabMeta = {
  readonly sessionProfileId?: string | null
  readonly sessionPartition?: string | null
}

/** Desktop-only state for a pure-client paired server that never lives on the server:
 *  local webview pages (browserRuntimeEnvironmentId === null), unsaved editor drafts, and the tabs shown. */
export type PureClientDesktopOverlay = {
  readonly browserPagesByWorkspace?: Readonly<Record<string, readonly BrowserPage[]>>
  readonly browserTabMetaByWorkspace?: Readonly<Record<string, PureClientDesktopBrowserTabMeta>>
  readonly openFilesWithDrafts?: Readonly<Record<string, readonly PersistedOpenFile[]>>
  /** Each workspace's front tab per tab group, the focused group's first. */
  readonly shownTabsByWorktree?: Readonly<Record<string, readonly string[]>>
}

/** Incremental per-window delta sent from a renderer to main's desktop overlay store. */
export type PureClientDesktopOverlayPatch = {
  readonly browserPagesSet?: Readonly<Record<string, readonly BrowserPage[]>>
  readonly browserPagesRemove?: readonly string[]
  readonly browserTabMetaSet?: Readonly<Record<string, PureClientDesktopBrowserTabMeta>>
  readonly browserTabMetaRemove?: readonly string[]
  readonly draftsSet?: Readonly<Record<string, PersistedOpenFile>>
  readonly draftsRemove?: readonly string[]
  readonly shownTabsSet?: Readonly<Record<string, readonly string[]>>
}

/** Stable per-tab key for an editor draft inside a pure-client desktop overlay patch. */
export function pureClientDraftTabKey(worktreeId: string, filePath: string): string {
  return `${worktreeId}\0${filePath}`
}
