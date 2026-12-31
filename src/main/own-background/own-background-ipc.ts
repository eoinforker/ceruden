import { app, dialog, ipcMain, type OpenDialogOptions } from 'electron'
import { readFile, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import type { OwnBackgroundPick } from '../../shared/appearance/own-background'
import { translateMain } from '../i18n/main-i18n'
import type { IpcHandleRegistrar } from '../ipc/lazy-ipc-handle-group'
import { focusedWindow } from '../window/app-window-registry'
import { resolveSenderWindow } from '../window/app-window-routing'
import { OWN_BACKGROUND_VIDEO_MAX_BYTES, OwnBackgroundFiles } from './own-background-files'

const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm']
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp']
const IMAGE_MAX_BYTES = 60 * 1024 * 1024

export function ownBackgroundFiles(): OwnBackgroundFiles {
  return new OwnBackgroundFiles(join(app.getPath('userData'), 'backgrounds'))
}

async function readPick(source: string): Promise<OwnBackgroundPick> {
  const extension = extname(source).slice(1).toLowerCase()
  const label = basename(source).slice(0, 120)
  const isVideo = VIDEO_EXTENSIONS.includes(extension)
  try {
    const info = await stat(source)
    if (!info.isFile() || (!isVideo && !IMAGE_EXTENSIONS.includes(extension))) {
      return { failed: 'unreadable' }
    }
    if (info.size > (isVideo ? OWN_BACKGROUND_VIDEO_MAX_BYTES : IMAGE_MAX_BYTES)) {
      return { failed: 'tooLarge' }
    }
    if (isVideo) {
      return { kind: 'video', fileName: await ownBackgroundFiles().addVideo(source), label }
    }
    const bytes = await readFile(source)
    return { kind: 'image', bytes: new Uint8Array(bytes).buffer, label }
  } catch {
    return { failed: 'unreadable' }
  }
}

export function registerOwnBackgroundHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('ownBackground:pick', async (event): Promise<OwnBackgroundPick | null> => {
    const parent = resolveSenderWindow(event.sender) ?? focusedWindow()?.window ?? null
    const options: OpenDialogOptions = {
      title: translateMain('native.dialog.pickBackground', 'Choose a background'),
      properties: ['openFile'],
      filters: [
        {
          name: translateMain('native.dialog.backgroundFiles', 'Pictures and videos'),
          extensions: [...IMAGE_EXTENSIONS, ...VIDEO_EXTENSIONS]
        }
      ]
    }
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)
    const source = result.canceled ? undefined : result.filePaths[0]
    return source ? readPick(source) : null
  })
  ipc.handle('ownBackground:saveImage', (_event, bytes: unknown): Promise<string> => {
    if (!(bytes instanceof ArrayBuffer)) {
      throw new Error('Invalid ownBackground:saveImage arguments')
    }
    return ownBackgroundFiles().addImage(new Uint8Array(bytes))
  })
  ipc.handle('ownBackground:discard', async (_event, fileName: unknown): Promise<void> => {
    if (typeof fileName === 'string') {
      await ownBackgroundFiles().discard(fileName)
    }
  })
}
