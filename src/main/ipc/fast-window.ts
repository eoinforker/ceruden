import { access, mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app, ipcMain } from 'electron'

const FAST_WINDOW_SENTINEL = 'opens-in-full-window'

const exists = (targetPath: string): Promise<boolean> =>
  access(targetPath).then(
    () => true,
    () => false
  )

const sentinelPathOf = (userDataPath: string): string => join(userDataPath, FAST_WINDOW_SENTINEL)

const fastWindowBinaryPathOf = (execPath: string, platform: NodeJS.Platform): string =>
  join(dirname(execPath), platform === 'win32' ? 'ceruden-chat-window.exe' : 'ceruden-chat-window')

/** Returns null only on pure Electron installs with neither the bundled fast-window binary nor the sentinel. */
export async function getOpensInFastWindow(
  userDataPath = app.getPath('userData'),
  execPath = process.execPath,
  platform: NodeJS.Platform = process.platform
): Promise<boolean | null> {
  const [hasSentinel, hasBinary] = await Promise.all([
    exists(sentinelPathOf(userDataPath)),
    exists(fastWindowBinaryPathOf(execPath, platform))
  ])
  if (hasSentinel) {
    return false
  }
  return hasBinary ? true : null
}

/** Updates `<userData>/opens-in-full-window` (read by native/chat-window/src/start.rs before launch). */
export async function setOpensInFastWindow(
  opens: boolean,
  userDataPath = app.getPath('userData')
): Promise<void> {
  const file = sentinelPathOf(userDataPath)
  if (opens) {
    await rm(file, { force: true })
    return
  }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, '')
}

export function registerFastWindowHandlers(): void {
  ipcMain.handle('app:getOpensInFastWindow', () => getOpensInFastWindow())
  ipcMain.handle('app:setOpensInFastWindow', async (_event, opens: unknown): Promise<void> => {
    if (typeof opens !== 'boolean') {
      throw new Error('Invalid fast window preference')
    }
    await setOpensInFastWindow(opens)
  })
}
