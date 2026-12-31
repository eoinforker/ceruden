// Clean-room MIT IPC handlers for Ceruden Cloud Sandboxes.
import {
  createCerudenCloudSandboxManager,
  isCerudenCloudProvider,
  type CerudenCloudCreateSandboxArgs,
  type CerudenCloudSandboxManager
} from '../../../shared/cloud-sandbox'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseCreateSandboxArgs(raw: unknown): CerudenCloudCreateSandboxArgs {
  if (!isRecord(raw) || typeof raw.name !== 'string') {
    throw new Error('createSandbox requires a name string.')
  }
  if (raw.repoUrl !== undefined && typeof raw.repoUrl !== 'string') {
    throw new TypeError('createSandbox repoUrl must be a string.')
  }
  if (raw.region !== undefined && typeof raw.region !== 'string') {
    throw new TypeError('createSandbox region must be a string.')
  }
  if (raw.provider !== undefined && !isCerudenCloudProvider(raw.provider)) {
    throw new Error('createSandbox provider must be cloudflare, fly, byo-ssh, or tailscale.')
  }
  return {
    name: raw.name,
    ...(raw.repoUrl !== undefined ? { repoUrl: raw.repoUrl } : {}),
    ...(raw.region !== undefined ? { region: raw.region } : {}),
    ...(raw.provider !== undefined ? { provider: raw.provider } : {})
  }
}

export function registerCerudenCloudHandlers(
  ipc: IpcHandleRegistrar,
  manager: CerudenCloudSandboxManager = createCerudenCloudSandboxManager()
): { manager: CerudenCloudSandboxManager; dispose: () => void } {
  ipc.handle('ceruden-tools:cloud:getStatus', () => manager.getStatus())
  ipc.handle('ceruden-tools:cloud:createSandbox', (_event, rawArgs?: unknown) =>
    manager.createSandbox(parseCreateSandboxArgs(rawArgs))
  )
  ipc.handle('ceruden-tools:cloud:stopSandbox', (_event, rawId?: unknown) => {
    if (typeof rawId !== 'string') {
      throw new TypeError('stopSandbox id must be a string.')
    }
    return manager.stopSandbox(rawId)
  })
  return {
    manager,
    dispose: () => manager.dispose()
  }
}
