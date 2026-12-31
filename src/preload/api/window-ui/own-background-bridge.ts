import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'

export const ownBackgroundApi = {
  pick: () => ipcRenderer.invoke('ownBackground:pick'),
  saveImage: (bytes) => ipcRenderer.invoke('ownBackground:saveImage', bytes),
  discard: (fileName) => ipcRenderer.invoke('ownBackground:discard', fileName)
} satisfies PreloadApi['ownBackground']
