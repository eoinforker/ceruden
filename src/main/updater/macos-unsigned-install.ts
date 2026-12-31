/** Substituted by electron.vite.config.ts; absent (signed) in dev and tests. */
declare const CERUDEN_UNSIGNED_BUILD: boolean | undefined

/** macOS only swaps in an update signed by the same developer, so an unsigned build must be replaced by hand. */
export const UNSIGNED_MAC_INSTALL =
  process.platform === 'darwin' &&
  // oxlint-disable-next-line unicorn/no-typeof-undefined -- undeclared outside electron-vite builds; a bare read throws.
  typeof CERUDEN_UNSIGNED_BUILD !== 'undefined' &&
  CERUDEN_UNSIGNED_BUILD

export function isUnsignedMacInstall(): boolean {
  return UNSIGNED_MAC_INSTALL
}
