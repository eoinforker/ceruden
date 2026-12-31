import { app } from 'electron'
import { join } from 'node:path'

let cerudenProfileDirectory: string | null = null

/** Browser profile ids repeat across Ceruden profiles ("default"), so their extension data lives per Ceruden profile. */
export function configureBrowserExtensionProfileDataDirectory(profileDirectory: string): void {
  cerudenProfileDirectory = profileDirectory
}

/** Root of the per-browser-profile extension stores (sync storage, grants and state, DNR). */
export function getBrowserExtensionProfileDataDirectory(): string {
  return join(cerudenProfileDirectory ?? app.getPath('userData'), 'browser-extensions')
}
