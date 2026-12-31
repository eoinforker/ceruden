// Puts the fast window beside the full app in a packed Linux or Windows folder. The Mac's bundle needs its own way.
import { createRequire } from 'node:module'
import { chmodSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { keyboardLibraries, libraries } from './window-libraries.mjs'

const { verifyLinuxGlibcFloor } = createRequire(import.meta.url)(
  '../native-build/linux/verify-linux-glibc-floor.cjs'
)
const FAST = 'ceruden-chat-window'

export function putWindowInApp({ folder, binary, windows }) {
  const licenses = path.join(folder, 'resources/fast-window-licenses')
  mkdirSync(licenses)
  copyFileSync(binary, path.join(folder, windows ? `${FAST}.exe` : FAST))
  writeFileSync(path.join(licenses, 'LIBRARIES.txt'), libraries(['--locked']))
  if (windows) {
    return
  }
  chmodSync(path.join(folder, FAST), 0o755)
  keyboardLibraries(folder, licenses)
  verifyLinuxGlibcFloor(path.join(folder, FAST))
  verifyLinuxGlibcFloor(path.join(folder, 'lib'))
  openAppImageInWindow(path.join(folder, 'AppRun'))
}

/** The updater, a relaunch and anything with a link or a switch still reach the full app. */
function openAppImageInWindow(launcher) {
  const script = readFileSync(launcher, 'utf8')
  const marker = 'BIN="$APPDIR/ceruden-ide"\n'
  if (script.split(marker).length !== 2) {
    throw new Error('The AppRun launcher changed; the AppImage cannot open in the fast window')
  }
  const choice = `if [ -z "\${CERUDEN_FULL_WINDOW-}\${APPIMAGE_SILENT_INSTALL-}\${APPIMAGE_EXIT_AFTER_INSTALL-}" ] &&
  { [ "$#" -eq 0 ] || [ "$*" = --no-sandbox ] ; } ; then
  BIN="$APPDIR/${FAST}"
fi
unset CERUDEN_FULL_WINDOW
`
  writeFileSync(
    launcher,
    script.replace(marker, () => marker + choice)
  )
}
