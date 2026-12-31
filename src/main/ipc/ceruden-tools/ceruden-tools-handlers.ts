// Clean-room MIT IPC handlers for Tailscale, Share, Design, Runners, Hygiene, Studio, Canvas, and Cloud.

import { app } from 'electron'
import type {
  CerudenDesignAuditSummary,
  CerudenShoulderCreateArgs,
  CerudenTailscaleStartArgs
} from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import type { CerudenCloudSandboxManager } from '../../../shared/cloud-sandbox'
import { auditDtcgTokens, extractWorkspaceDtcgTokens } from '../../design-audit/design-engine'
import type { LocalRunnerFetchFn } from '../../open-weight-runners/open-weight-runners'
import { isValidPort } from '../../tailscale-serve/serve-address'
import type { RuntimeStore } from '../../runtime/construction/runtime-store-contract'
import { mainProcessState } from '../../startup/main-process-state'
import { resolveDesktopAuthorizedPath } from '../filesystem/access/local-file-access-resolution'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { registerCerudenCanvasFsHandlers } from './ceruden-canvas-fs-handlers'
import { registerCerudenCloudHandlers } from './ceruden-cloud-handlers'
import { registerCerudenHygieneHandlers } from './ceruden-hygiene-handlers'
import { registerCerudenRunnersHandlers } from './ceruden-runners-handlers'
import {
  registerCerudenStudioFsHandlers,
  resolveValidatedWorkspaceDir
} from './ceruden-studio-fs-handlers'
import { registerStudioSourceFileHandlers } from './studio-source-file-handlers'
import { CERUDEN_TOOLS_IPC_CHANNELS } from './ceruden-tools-channels'
import {
  createShoulderShareController,
  type ShoulderShareController
} from './shoulder-share-controller'
import {
  createTailscaleServeController,
  DEFAULT_TAILSCALE_LOCAL_PORT,
  type TailscaleServeController
} from './tailscale-serve-controller'

export { CERUDEN_TOOLS_IPC_CHANNELS }

export type CerudenToolsHandlerOptions = {
  readonly store?: RuntimeStore
  readonly tailscale?: TailscaleServeController
  readonly shoulder?: ShoulderShareController
  readonly cloud?: CerudenCloudSandboxManager
  readonly runnersFetchFn?: LocalRunnerFetchFn
  readonly authorizeWorkspacePath?: (workspacePath: string) => Promise<string>
  readonly subscribeBeforeQuit?: (listener: () => void) => () => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function resolveDefaultRuntimePort(): number {
  const endpoint = mainProcessState.core.runtimeRpc?.getWebSocketEndpoint()
  if (typeof endpoint === 'string' && endpoint.length > 0) {
    try {
      const parsedPort = Number(new URL(endpoint).port)
      if (isValidPort(parsedPort)) {
        return parsedPort
      }
    } catch {
      // Fall through to default port when runtime endpoint is unavailable.
    }
  }
  return DEFAULT_TAILSCALE_LOCAL_PORT
}

function parseTailscaleStartArgs(raw: unknown): CerudenTailscaleStartArgs {
  if (raw === undefined || raw === null) {
    return {}
  }
  if (!isRecord(raw)) {
    throw new Error('Tailscale Serve start arguments must be an object.')
  }
  if (raw.port !== undefined && typeof raw.port !== 'number') {
    throw new TypeError('Tailscale Serve port must be a number.')
  }
  if (raw.servePort !== undefined && typeof raw.servePort !== 'number') {
    throw new TypeError('Tailscale Serve HTTPS port must be a number.')
  }
  if (raw.targetHost !== undefined && typeof raw.targetHost !== 'string') {
    throw new TypeError('Tailscale Serve targetHost must be a string.')
  }
  return {
    ...(raw.port !== undefined ? { port: raw.port } : {}),
    ...(raw.servePort !== undefined ? { servePort: raw.servePort } : {}),
    ...(raw.targetHost !== undefined ? { targetHost: raw.targetHost } : {})
  }
}

function parseShoulderCreateArgs(raw: unknown): CerudenShoulderCreateArgs {
  if (!isRecord(raw)) {
    throw new Error('Share session arguments must be an object.')
  }
  if (raw.scope !== 'read-only' && raw.scope !== 'guided') {
    throw new Error('Share scope must be "read-only" or "guided".')
  }
  if (typeof raw.ttlMinutes !== 'number') {
    throw new TypeError('Share ttlMinutes must be a number.')
  }
  if (raw.label !== undefined && typeof raw.label !== 'string') {
    throw new TypeError('Share label must be a string.')
  }
  return {
    scope: raw.scope,
    ttlMinutes: raw.ttlMinutes,
    ...(raw.label !== undefined ? { label: raw.label } : {})
  }
}

async function runDesignAudit(
  rawArgs: unknown,
  authorizeWorkspacePath: (workspacePath: string) => Promise<string>
): Promise<CerudenDesignAuditSummary> {
  if (!isRecord(rawArgs) || typeof rawArgs.workspacePath !== 'string') {
    throw new Error('Design audit requires a workspacePath string.')
  }
  const workspacePath = await resolveValidatedWorkspaceDir(
    rawArgs.workspacePath,
    authorizeWorkspacePath
  )
  const extracted = await extractWorkspaceDtcgTokens(workspacePath)
  const report = auditDtcgTokens(extracted.document)
  const total = report.contrastChecks.length
  let aaPass = 0
  let aaaPass = 0
  for (const check of report.contrastChecks) {
    if (check.pass) {
      aaPass += 1
    }
    if (check.aaaNormal === true) {
      aaaPass += 1
    }
  }
  return {
    workspacePath,
    scannedFiles: extracted.scannedFiles,
    sourceFiles: extracted.sourceFiles,
    tokenCount: report.tokenCount,
    groups: extracted.groups,
    valid: report.valid,
    contrastSummary: {
      total,
      aaPass,
      aaFail: total - aaPass,
      aaaPass
    },
    contrastChecks: report.contrastChecks,
    issues: report.issues
  }
}

function defaultSubscribeBeforeQuit(listener: () => void): () => void {
  app.once('before-quit', listener)
  app.once('will-quit', listener)
  return () => {
    app.removeListener('before-quit', listener)
    app.removeListener('will-quit', listener)
  }
}

export function registerCerudenToolsHandlers(
  ipc: IpcHandleRegistrar,
  options: CerudenToolsHandlerOptions = {}
): { dispose: () => Promise<void> } {
  const tailscale =
    options.tailscale ??
    createTailscaleServeController({ getDefaultPort: resolveDefaultRuntimePort })
  const shoulder = options.shoulder ?? createShoulderShareController()
  const authorizeWorkspacePath =
    options.authorizeWorkspacePath ??
    ((workspacePath: string) => {
      if (!options.store) {
        throw new Error('Workspace store is unavailable for workspace path authorization.')
      }
      return resolveDesktopAuthorizedPath(workspacePath, options.store)
    })

  ipc.handle('ceruden-tools:tailscale:getStatus', () => tailscale.getStatus())
  ipc.handle('ceruden-tools:tailscale:start', (_event, rawArgs?: unknown) =>
    tailscale.start(parseTailscaleStartArgs(rawArgs))
  )
  ipc.handle('ceruden-tools:tailscale:stop', () => tailscale.stop())

  ipc.handle('ceruden-tools:shoulder:listSessions', () => shoulder.listSessions())
  ipc.handle('ceruden-tools:shoulder:createSession', (_event, rawArgs?: unknown) =>
    shoulder.createSession(parseShoulderCreateArgs(rawArgs))
  )
  ipc.handle('ceruden-tools:shoulder:revokeSession', (_event, rawId?: unknown) => {
    if (typeof rawId !== 'string') {
      throw new TypeError('Share session id must be a string.')
    }
    return shoulder.revokeSession(rawId)
  })
  ipc.handle('ceruden-tools:shoulder:getAuditLog', () => shoulder.getAuditLog())

  ipc.handle('ceruden-tools:design:runAudit', (_event, rawArgs?: unknown) =>
    runDesignAudit(rawArgs, authorizeWorkspacePath)
  )

  registerCerudenRunnersHandlers(ipc, { fetchFn: options.runnersFetchFn })
  registerCerudenHygieneHandlers(ipc, authorizeWorkspacePath)
  registerStudioSourceFileHandlers(ipc, authorizeWorkspacePath)
  registerCerudenStudioFsHandlers(ipc, authorizeWorkspacePath)
  registerCerudenCanvasFsHandlers(ipc, authorizeWorkspacePath)
  const cloud = registerCerudenCloudHandlers(ipc, options.cloud)

  let disposePromise: Promise<void> | null = null
  const dispose = (): Promise<void> => {
    if (!disposePromise) {
      unsubscribeQuit()
      cloud.dispose()
      disposePromise = Promise.allSettled([tailscale.dispose(), shoulder.dispose()]).then(
        () => undefined
      )
    }
    return disposePromise
  }

  const onQuit = (): void => {
    void dispose()
  }
  const unsubscribeQuit = (options.subscribeBeforeQuit ?? defaultSubscribeBeforeQuit)(onQuit)

  return { dispose }
}
