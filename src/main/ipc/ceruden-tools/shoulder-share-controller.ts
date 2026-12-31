// Clean-room MIT controller managing an on-demand loopback Over-the-Shoulder Share server.

import type {
  CerudenShoulderAuditItem,
  CerudenShoulderCreateArgs,
  CerudenShoulderCreateResult,
  CerudenShoulderRevokeResult,
  CerudenShoulderScope,
  CerudenShoulderSessionSummary
} from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import {
  createShoulderHttpServer,
  DEFAULT_SHOULDER_HOST,
  MAX_SHOULDER_TTL_MS,
  type ShoulderAuditEntry,
  type ShoulderServerHandle,
  type ShoulderServerOptions,
  type ShoulderTarget
} from '../../shoulder-sharing'
import { createDesktopShoulderAdapter, sanitizeShoulderLabel } from './shoulder-desktop-adapter'

const MIN_TTL_MINUTES = 1
const MAX_TTL_MINUTES = 240
const MAX_SESSION_ID_CHARS = 128
const MAX_AUDIT_HISTORY = 100

type TrackedSession = {
  readonly id: string
  readonly label: string
  readonly scope: CerudenShoulderScope
  readonly url: string
  readonly createdAt: number
  readonly expiresAt: number
}

export type ShoulderShareControllerDeps = {
  readonly createServer?: (options: ShoulderServerOptions) => Promise<ShoulderServerHandle>
  readonly now?: () => number
  readonly getDesktopTargets?: () => readonly ShoulderTarget[]
}

export type ShoulderShareController = {
  listSessions(): Promise<CerudenShoulderSessionSummary[]>
  createSession(args: CerudenShoulderCreateArgs): Promise<CerudenShoulderCreateResult>
  revokeSession(id: string): Promise<CerudenShoulderRevokeResult>
  getAuditLog(): Promise<CerudenShoulderAuditItem[]>
  isServerRunning(): boolean
  dispose(): Promise<void>
}

function toAuditItem(
  sessionId: string,
  sessionLabel: string,
  entry: ShoulderAuditEntry
): CerudenShoulderAuditItem {
  return {
    sessionId,
    sessionLabel,
    seq: entry.seq,
    at: entry.at,
    role: entry.role,
    tokenId: entry.tokenId,
    method: entry.method,
    path: entry.path,
    action: entry.action,
    status: entry.status,
    ...(entry.detail !== undefined ? { detail: entry.detail } : {})
  }
}

export function createShoulderShareController(
  deps: ShoulderShareControllerDeps = {}
): ShoulderShareController {
  const createServer = deps.createServer ?? createShoulderHttpServer
  const now = deps.now ?? (() => Date.now())
  const activeSessions = new Map<string, TrackedSession>()
  const sessionTargets = new Map<string, Map<string, ShoulderTarget>>()
  const archivedAudit: CerudenShoulderAuditItem[] = []
  let server: ShoulderServerHandle | null = null
  let startingServer: Promise<ShoulderServerHandle> | null = null
  let disposed = false

  const adapter = createDesktopShoulderAdapter({
    now,
    sessionTargets,
    getDesktopTargets: deps.getDesktopTargets
  })

  const archiveSessionAudit = (id: string, label: string): void => {
    if (!server) {
      return
    }
    for (const entry of server.registry.getAuditLog(id)) {
      archivedAudit.push(toAuditItem(id, label, entry))
    }
    if (archivedAudit.length > MAX_AUDIT_HISTORY) {
      archivedAudit.splice(0, archivedAudit.length - MAX_AUDIT_HISTORY)
    }
  }

  const stopServer = async (): Promise<boolean> => {
    const pending = startingServer
    startingServer = null
    if (pending) {
      const started = await pending.catch(() => null)
      if (started && started !== server) {
        await started.dispose().catch(() => undefined)
      }
    }
    const current = server
    server = null
    if (!current) {
      return false
    }
    await current.dispose().catch(() => undefined)
    return true
  }

  const pruneInactiveSessions = async (): Promise<boolean> => {
    const currentTime = now()
    for (const [id, tracked] of activeSessions.entries()) {
      const live = server?.registry.getSession(id) ?? null
      if (!live || live.revokedAt !== null || currentTime >= live.expiresAt) {
        archiveSessionAudit(id, tracked.label)
        activeSessions.delete(id)
        sessionTargets.delete(id)
      }
    }
    return server !== null && activeSessions.size === 0 ? stopServer() : false
  }

  const ensureServer = async (): Promise<ShoulderServerHandle> => {
    if (server) {
      return server
    }
    if (!startingServer) {
      startingServer = createServer({
        adapter,
        host: DEFAULT_SHOULDER_HOST,
        port: 0,
        allowNonLoopback: false,
        now,
        registryOptions: {
          maxTtlMs: MAX_SHOULDER_TTL_MS,
          now,
          onOrphanSwept: (entry) => {
            const tracked = activeSessions.get(entry.sessionId)
            if (tracked) {
              archiveSessionAudit(entry.sessionId, tracked.label)
            }
            activeSessions.delete(entry.sessionId)
            sessionTargets.delete(entry.sessionId)
            if (activeSessions.size === 0) {
              void stopServer()
            }
          }
        }
      })
        .then((handle) => {
          startingServer = null
          if (disposed) {
            void handle.dispose().catch(() => undefined)
            throw new Error('Over-the-shoulder sharing controller has been disposed.')
          }
          server = handle
          return handle
        })
        .catch((error: unknown) => {
          startingServer = null
          throw error
        })
    }
    return startingServer
  }

  return {
    listSessions: async () => {
      await pruneInactiveSessions()
      const summaries: CerudenShoulderSessionSummary[] = []
      for (const tracked of activeSessions.values()) {
        summaries.push({
          ...tracked,
          auditCount: server?.registry.getSession(tracked.id)?.auditCount ?? 0
        })
      }
      return summaries.sort((a, b) => b.createdAt - a.createdAt)
    },

    createSession: async (args) => {
      if (disposed) {
        throw new Error('Over-the-shoulder sharing controller has been disposed.')
      }
      if (args.scope !== 'read-only' && args.scope !== 'guided') {
        throw new Error('Share scope must be "read-only" or "guided".')
      }
      if (
        typeof args.ttlMinutes !== 'number' ||
        !Number.isFinite(args.ttlMinutes) ||
        args.ttlMinutes < MIN_TTL_MINUTES ||
        args.ttlMinutes > MAX_TTL_MINUTES
      ) {
        throw new RangeError(
          `Share TTL must be between ${MIN_TTL_MINUTES} and ${MAX_TTL_MINUTES} minutes.`
        )
      }
      const handle = await ensureServer()
      const grant = handle.registry.createSession({
        label: sanitizeShoulderLabel(args.label),
        ttlMs: Math.round(args.ttlMinutes * 60_000)
      })
      const isGuided = args.scope === 'guided'
      const token = isGuided ? grant.writeToken : grant.readToken
      const tokenId = isGuided ? grant.session.writeTokenId : grant.session.readTokenId
      handle.registry.recordAudit(grant.session.id, {
        role: isGuided ? 'write' : 'read',
        tokenId,
        method: 'LOCAL',
        path: '/session',
        action: 'session.created',
        status: 201,
        detail: args.scope
      })
      const tracked: TrackedSession = {
        id: grant.session.id,
        label: grant.session.label,
        scope: args.scope,
        url: handle.urlForToken(token),
        createdAt: grant.session.createdAt,
        expiresAt: grant.session.expiresAt
      }
      activeSessions.set(tracked.id, tracked)
      return {
        session: {
          ...tracked,
          auditCount: handle.registry.getSession(tracked.id)?.auditCount ?? 1
        },
        baseUrl: handle.baseUrl
      }
    },

    revokeSession: async (rawId) => {
      const id = typeof rawId === 'string' ? rawId.trim() : ''
      if (id.length === 0 || id.length > MAX_SESSION_ID_CHARS) {
        throw new Error('Share session id must be a non-empty string.')
      }
      if (!server) {
        return { revoked: false, serverStopped: false }
      }
      const tracked = activeSessions.get(id)
      const before = server.registry.getSession(id)
      const revoked = server.registry.revoke(id)
      if (revoked) {
        const isGuided = tracked?.scope === 'guided'
        server.registry.recordAudit(id, {
          role: isGuided ? 'write' : 'read',
          tokenId: isGuided ? (before?.writeTokenId ?? 'local') : (before?.readTokenId ?? 'local'),
          method: 'LOCAL',
          path: '/revoke',
          action: 'session.revoked',
          status: 200
        })
        archiveSessionAudit(id, tracked?.label ?? before?.label ?? 'Shared session')
        activeSessions.delete(id)
        sessionTargets.delete(id)
      }
      const serverStopped = await pruneInactiveSessions()
      return { revoked, serverStopped }
    },

    getAuditLog: async () => {
      await pruneInactiveSessions()
      const combined: CerudenShoulderAuditItem[] = [...archivedAudit]
      if (server) {
        for (const tracked of activeSessions.values()) {
          for (const entry of server.registry.getAuditLog(tracked.id)) {
            combined.push(toAuditItem(tracked.id, tracked.label, entry))
          }
        }
      }
      combined.sort((a, b) => b.at.localeCompare(a.at) || b.seq - a.seq)
      return combined.slice(0, MAX_AUDIT_HISTORY)
    },

    isServerRunning: () => server !== null,

    dispose: async () => {
      disposed = true
      for (const [id, tracked] of activeSessions.entries()) {
        archiveSessionAudit(id, tracked.label)
      }
      activeSessions.clear()
      sessionTargets.clear()
      await stopServer()
    }
  }
}
