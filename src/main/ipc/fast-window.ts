import { access, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app, ipcMain } from 'electron'

/** The fast window looks for this file before it draws anything (native/chat-window/src/start.rs). */
const choiceFile = (): string => join(app.getPath('userData'), 'opens-in-full-window')

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

export function registerFastWindowHandlers(): void {
  ipcMain.handle('app:getOpensInFastWindow', async (): Promise<boolean | null> => {
    const name = process.platform === 'win32' ? 'ceruden-chat-window.exe' : 'ceruden-chat-window'
    const has = await exists(join(dirname(process.execPath), name))
    return has ? !(await exists(choiceFile())) : null
  })
  ipcMain.handle('app:setOpensInFastWindow', async (_event, opens: unknown): Promise<void> => {
    await (opens === true ? rm(choiceFile(), { force: true }) : writeFile(choiceFile(), ''))
  })
}
