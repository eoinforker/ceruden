// Makes a packed Ceruden.app open in its fast window, with the full app behind it. Signing comes after.
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync } from 'node:fs'
import path from 'node:path'
import { startBehindWithoutDockIcon } from './start-without-dock-icon.mjs'

const FAST = 'ceruden-chat-window'

export function putWindowInMacApp({ app, binary }) {
  const fast = path.join(app, 'Contents/MacOS', FAST)
  copyFileSync(binary, fast)
  chmodSync(fast, 0o755)
  const about = path.join(app, 'Contents/Info.plist')
  const set = (...change) =>
    execFileSync('plutil', ['-replace', ...change, about], { stdio: 'inherit' })
  set('CFBundleExecutable', '-string', FAST)
  startBehindWithoutDockIcon(app)
}
