import { ipcMain } from 'electron'

/** Unified Electron builds always launch directly into the single desktop app. */
export function registerFastWindowHandlers(): void {
  ipcMain.handle('app:getOpensInFastWindow', async (): Promise<boolean | null> => null)
  ipcMain.handle('app:setOpensInFastWindow', async (): Promise<void> => {})
}
