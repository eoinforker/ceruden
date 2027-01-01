import { ipcRenderer } from 'electron'
import type { AcpRegistryInstallRequest } from '../../../shared/acp/acp-registry-types'
import type { PreloadApi } from '../../api-types'

export const acpRegistryApi = {
  list: () => ipcRenderer.invoke('acpRegistry:list'),
  refresh: () => ipcRenderer.invoke('acpRegistry:refresh'),
  install: (request: AcpRegistryInstallRequest) =>
    ipcRenderer.invoke('acpRegistry:install', request),
  remove: (id: string) => ipcRenderer.invoke('acpRegistry:remove', id)
} satisfies NonNullable<PreloadApi['acpRegistry']>
