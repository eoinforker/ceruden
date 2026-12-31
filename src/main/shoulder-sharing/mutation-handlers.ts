// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type * as http from 'node:http'
import {
  closeTargetSafely,
  parseActionRequest,
  parseOpenTargetRequest,
  readBoundedJsonBody,
  sendJson,
  sendSerializedJson
} from './http-codec'
import type { HostAllowlist } from './request-guards'
import type {
  ResolvedShoulderSession,
  ShoulderSessionRegistry,
  ShoulderTarget,
  ShoulderTargetAdapter
} from './types'

export type ShoulderRouteContext = {
  readonly adapter: ShoulderTargetAdapter
  readonly registry: ShoulderSessionRegistry
  readonly maxBodyBytes: number
  readonly now: () => number
  readonly getBaseUrl: () => string
  readonly getHostAllowlist: () => HostAllowlist
  readonly closingTargets: Set<string>
}

export function recordShoulderAudit(
  ctx: ShoulderRouteContext,
  auth: ResolvedShoulderSession,
  method: string,
  subpath: string,
  action: string,
  status: number,
  rawToken: string,
  detail?: string
): void {
  ctx.registry.recordAudit(auth.session.id, {
    role: auth.role,
    tokenId: auth.tokenId,
    method,
    path: `/<token>${subpath}`,
    action,
    status,
    redactToken: rawToken,
    ...(detail !== undefined ? { detail } : {})
  })
}

function stillAuthorizedWrite(
  ctx: ShoulderRouteContext,
  auth: ResolvedShoulderSession,
  rawToken: string
): boolean {
  const current = ctx.registry.verifyToken(rawToken)
  return current !== null && current.session.id === auth.session.id && current.role === 'write'
}

export async function handleAction(
  ctx: ShoulderRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  auth: ResolvedShoulderSession,
  rawToken: string
): Promise<void> {
  const body = await readBoundedJsonBody(req, ctx.maxBodyBytes)
  const closeOnOversize = !body.ok && body.status === 413
  if (!stillAuthorizedWrite(ctx, auth, rawToken)) {
    sendJson(res, 404, { error: 'Not found' }, closeOnOversize)
    return
  }
  if (!body.ok) {
    recordShoulderAudit(
      ctx,
      auth,
      'POST',
      '/action',
      'action.rejected',
      body.status,
      rawToken,
      body.error
    )
    sendJson(res, body.status, { error: body.error }, closeOnOversize)
    return
  }
  const action = parseActionRequest(body.value)
  if (!action) {
    recordShoulderAudit(
      ctx,
      auth,
      'POST',
      '/action',
      'action.rejected',
      400,
      rawToken,
      'Invalid action payload'
    )
    sendJson(res, 400, { error: 'Invalid action payload' })
    return
  }
  let payload: string
  try {
    const result = await ctx.adapter.performAction(auth.session.id, action)
    payload = JSON.stringify({ ok: true, result })
  } catch {
    recordShoulderAudit(ctx, auth, 'POST', '/action', action.type, 500, rawToken, action.targetId)
    sendJson(res, 500, { error: 'Internal server error' })
    return
  }
  recordShoulderAudit(ctx, auth, 'POST', '/action', action.type, 200, rawToken, action.targetId)
  sendSerializedJson(res, 200, payload)
}

export async function handleOpenTarget(
  ctx: ShoulderRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse,
  auth: ResolvedShoulderSession,
  rawToken: string
): Promise<void> {
  const body = await readBoundedJsonBody(req, ctx.maxBodyBytes)
  const closeOnOversize = !body.ok && body.status === 413
  if (!stillAuthorizedWrite(ctx, auth, rawToken)) {
    sendJson(res, 404, { error: 'Not found' }, closeOnOversize)
    return
  }
  if (!body.ok) {
    recordShoulderAudit(
      ctx,
      auth,
      'POST',
      '/targets/open',
      'target.open.rejected',
      body.status,
      rawToken,
      body.error
    )
    sendJson(res, body.status, { error: body.error }, closeOnOversize)
    return
  }
  const openReq = parseOpenTargetRequest(body.value)
  if (!openReq) {
    recordShoulderAudit(
      ctx,
      auth,
      'POST',
      '/targets/open',
      'target.open.rejected',
      400,
      rawToken,
      'Invalid target payload'
    )
    sendJson(res, 400, { error: 'Invalid target payload' })
    return
  }
  let created: ShoulderTarget
  try {
    created = await ctx.adapter.openTarget(auth.session.id, openReq)
  } catch {
    recordShoulderAudit(ctx, auth, 'POST', '/targets/open', 'target.open', 500, rawToken)
    sendJson(res, 500, { error: 'Internal server error' })
    return
  }
  if (!ctx.registry.registerOwnedTarget(auth.session.id, created.id)) {
    await closeTargetSafely(ctx.adapter, auth.session.id, created.id)
    sendJson(res, 404, { error: 'Not found' })
    return
  }
  let payload: string
  try {
    payload = JSON.stringify({ target: { ...created, createdBySession: true } })
  } catch {
    recordShoulderAudit(
      ctx,
      auth,
      'POST',
      '/targets/open',
      'target.open',
      500,
      rawToken,
      created.id
    )
    sendJson(res, 500, { error: 'Internal server error' })
    return
  }
  recordShoulderAudit(ctx, auth, 'POST', '/targets/open', 'target.open', 201, rawToken, created.id)
  sendSerializedJson(res, 201, payload)
}

export async function handleCloseTarget(
  ctx: ShoulderRouteContext,
  res: http.ServerResponse,
  auth: ResolvedShoulderSession,
  auditSubpath: string,
  targetId: string,
  rawToken: string
): Promise<void> {
  if (!ctx.registry.isOwnedTarget(auth.session.id, targetId)) {
    let exists = false
    try {
      const targets = await ctx.adapter.listTargets(auth.session.id)
      exists = targets.some((target) => target.id === targetId)
    } catch {
      recordShoulderAudit(
        ctx,
        auth,
        'DELETE',
        auditSubpath,
        'target.close',
        500,
        rawToken,
        targetId
      )
      sendJson(res, 500, { error: 'Internal server error' })
      return
    }
    const status = exists ? 403 : 404
    recordShoulderAudit(
      ctx,
      auth,
      'DELETE',
      auditSubpath,
      'target.close.denied',
      status,
      rawToken,
      targetId
    )
    sendJson(res, status, {
      error: exists ? 'Target is not owned by this share session' : 'Target not found'
    })
    return
  }
  const lockKey = `${auth.session.id}\0${targetId}`
  if (ctx.closingTargets.has(lockKey)) {
    recordShoulderAudit(
      ctx,
      auth,
      'DELETE',
      auditSubpath,
      'target.close.conflict',
      409,
      rawToken,
      targetId
    )
    sendJson(res, 409, { error: 'Target close already in progress' })
    return
  }
  ctx.closingTargets.add(lockKey)
  try {
    await ctx.adapter.closeTarget(auth.session.id, targetId)
  } catch {
    recordShoulderAudit(ctx, auth, 'DELETE', auditSubpath, 'target.close', 500, rawToken, targetId)
    sendJson(res, 500, { error: 'Internal server error' })
    return
  } finally {
    ctx.closingTargets.delete(lockKey)
  }
  ctx.registry.unregisterOwnedTarget(auth.session.id, targetId)
  const payload = JSON.stringify({ ok: true, targetId })
  recordShoulderAudit(ctx, auth, 'DELETE', auditSubpath, 'target.close', 200, rawToken, targetId)
  sendSerializedJson(res, 200, payload)
}
