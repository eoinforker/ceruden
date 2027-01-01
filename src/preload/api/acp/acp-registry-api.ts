import type {
  AcpRegistryCatalogSnapshot,
  AcpRegistryInstallRequest,
  AcpRegistryInstallResult,
  AcpRegistryRemoveResult
} from '../../../shared/acp/acp-registry-types'

export type AcpRegistryApi = {
  list: () => Promise<AcpRegistryCatalogSnapshot>
  refresh: () => Promise<AcpRegistryCatalogSnapshot>
  install: (request: AcpRegistryInstallRequest) => Promise<AcpRegistryInstallResult>
  remove: (id: string) => Promise<AcpRegistryRemoveResult>
}
