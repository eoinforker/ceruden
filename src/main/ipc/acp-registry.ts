import { ipcMain } from 'electron'
import {
  acpRegistryIdSchema,
  acpRegistryInstallRequestSchema,
  type AcpRegistryCatalogSnapshot,
  type AcpRegistryInstallResult,
  type AcpRegistryRemoveResult
} from '../../shared/acp/acp-registry-types'
import {
  getAcpRegistryService,
  type AcpRegistryService
} from '../acp/registry/acp-registry-service'
import type { Store } from '../persistence/loading-store/store'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

export function registerAcpRegistryHandlers(
  store: Store,
  ipc: IpcHandleRegistrar = ipcMain,
  service: AcpRegistryService = getAcpRegistryService()
): void {
  ipc.handle('acpRegistry:list', (): Promise<AcpRegistryCatalogSnapshot> =>
    service.getCatalog({ store })
  )

  ipc.handle('acpRegistry:refresh', (): Promise<AcpRegistryCatalogSnapshot> =>
    service.getCatalog({ forceRefresh: true, store })
  )

  ipc.handle(
    'acpRegistry:install',
    (_event, rawRequest: unknown): Promise<AcpRegistryInstallResult> => {
      const parsed = acpRegistryInstallRequestSchema.safeParse(rawRequest)
      if (!parsed.success) {
        return Promise.resolve({
          ok: false,
          error: 'Invalid ACP Registry install request.'
        })
      }
      return service.install(parsed.data, store)
    }
  )

  ipc.handle('acpRegistry:remove', (_event, rawId: unknown): Promise<AcpRegistryRemoveResult> => {
    const parsed = acpRegistryIdSchema.safeParse(rawId)
    if (!parsed.success) {
      return Promise.resolve({
        ok: false,
        error: 'Invalid ACP Registry agent ID.'
      })
    }
    return service.remove(parsed.data, store)
  })
}
