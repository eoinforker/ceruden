/** Shift traditionally forces system browser; the inversion setting instead chooses the other destination when system is already default. */
export function resolveModifierRouting(
  modifierHeld: boolean,
  openLinksInApp: boolean,
  modifierInverts: boolean
): { wantsCeruden: boolean; wantsSystemBrowser: boolean } {
  if (!modifierHeld) {
    return { wantsCeruden: false, wantsSystemBrowser: false }
  }
  if (!modifierInverts) {
    return { wantsCeruden: false, wantsSystemBrowser: true }
  }
  return { wantsCeruden: !openLinksInApp, wantsSystemBrowser: openLinksInApp }
}
