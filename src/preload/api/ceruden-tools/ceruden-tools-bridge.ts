import { ipcRenderer } from 'electron'
import type { PreloadApi } from '../../api-types'
import type {
  CerudenCloudProvider,
  CerudenDesignAuditArgs,
  CerudenShoulderCreateArgs,
  CerudenTailscaleStartArgs
} from './ceruden-tools-api'

export const cerudenToolsApi = {
  tailscale: {
    getStatus: () => ipcRenderer.invoke('ceruden-tools:tailscale:getStatus'),
    start: (args?: CerudenTailscaleStartArgs) =>
      ipcRenderer.invoke('ceruden-tools:tailscale:start', args),
    stop: () => ipcRenderer.invoke('ceruden-tools:tailscale:stop')
  },
  shoulder: {
    listSessions: () => ipcRenderer.invoke('ceruden-tools:shoulder:listSessions'),
    createSession: (args: CerudenShoulderCreateArgs) =>
      ipcRenderer.invoke('ceruden-tools:shoulder:createSession', args),
    revokeSession: (id: string) => ipcRenderer.invoke('ceruden-tools:shoulder:revokeSession', id),
    getAuditLog: () => ipcRenderer.invoke('ceruden-tools:shoulder:getAuditLog')
  },
  runDesignAudit: (args: CerudenDesignAuditArgs) =>
    ipcRenderer.invoke('ceruden-tools:design:runAudit', args),
  runners: {
    listCatalog: () => ipcRenderer.invoke('ceruden-tools:runners:listCatalog'),
    probe: (args: { id: string; baseUrl?: string }) =>
      ipcRenderer.invoke('ceruden-tools:runners:probe', args),
    generateColabNotebook: (args: { modelId: string; quantization?: string }) =>
      ipcRenderer.invoke('ceruden-tools:runners:generateColabNotebook', args),
    renderModelsYaml: (args: { runnerId: string; baseUrl: string; modelIds: readonly string[] }) =>
      ipcRenderer.invoke('ceruden-tools:runners:renderModelsYaml', args)
  },
  hygiene: {
    runAudit: (args: { workspacePath: string }) =>
      ipcRenderer.invoke('ceruden-tools:hygiene:runAudit', args),
    exportSarif: (args: { workspacePath: string }) =>
      ipcRenderer.invoke('ceruden-tools:hygiene:exportSarif', args)
  },
  studio: {
    readSource: (args: { workspacePath: string; filePath: string }) =>
      ipcRenderer.invoke('ceruden-tools:studio:readSource', args),
    writeSource: (args: {
      workspacePath: string
      filePath: string
      expected: string
      content: string
    }) => ipcRenderer.invoke('ceruden-tools:studio:writeSource', args),
    saveDesignRules: (args: { workspacePath: string; rulesMarkdown: string }) =>
      ipcRenderer.invoke('ceruden-tools:studio:saveDesignRules', args)
  },
  canvas: {
    promoteToVite: (args: { targetDir: string; projectName: string; html: string; css?: string }) =>
      ipcRenderer.invoke('ceruden-tools:canvas:promoteToVite', args)
  },
  cloud: {
    getStatus: () => ipcRenderer.invoke('ceruden-tools:cloud:getStatus'),
    createSandbox: (args: {
      name: string
      repoUrl?: string
      region?: string
      provider?: CerudenCloudProvider
    }) => ipcRenderer.invoke('ceruden-tools:cloud:createSandbox', args),
    stopSandbox: (id: string) => ipcRenderer.invoke('ceruden-tools:cloud:stopSandbox', id)
  }
} satisfies NonNullable<PreloadApi['cerudenTools']>
