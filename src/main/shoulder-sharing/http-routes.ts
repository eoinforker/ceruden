// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type * as http from 'node:http'
import { renderShoulderGuide } from './guide-text'
import { decodeSegment, MAX_SHOULDER_TARGET_ID_CHARS, sendJson, sendText } from './http-codec'
import {
  handleAction,
  handleCloseTarget,
  handleOpenTarget,
  recordShoulderAudit,
  type ShoulderRouteContext
} from './mutation-handlers'
import {
  isJsonContentType,
  parseOriginFormUrl,
  validateRequestHost,
  validateSameOriginMutation,
  type ParsedHost
} from './request-guards'
import type { ResolvedShoulderSession, ShoulderSessionStatusView } from './types'

export type { ShoulderRouteContext }

const TOKEN_ROUTE_RE = /^\/([^/]+)(\/.*)?$/
const SINGLE_TARGET_RE = /^\/targets\/([^/]+)$/

function requireMethod(
  res: http.ServerResponse,
  actual: string,
  expected: string,
  allowHeader = expected
): boolean {
  if (actual === expected) {
    return true
  }
  sendJson(res, 405, { error: 'Method not allowed' }, false, { Allow: allowHeader })
  return false
}

function requireSameOrigin(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  requestHost: ParsedHost
): boolean {
  const check = validateSameOriginMutation(req, requestHost)
  if (check.ok) {
    return true
  }
  sendJson(res, 403, { error: check.error })
  return false
}

function requireWrite(
  ctx: ShoulderRouteContext,
  auth: ResolvedShoulderSession,
  res: http.ServerResponse,
  method: string,
  subpath: string,
  deniedAction: string,
  rawToken: string
): boolean {
  if (auth.role === 'write') {
    return true
  }
  recordShoulderAudit(ctx, auth, method, subpath, deniedAction, 403, rawToken)
  sendJson(res, 403, { error: 'Write token required' })
  return false
}

function requireJsonBody(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  if (isJsonContentType(req)) {
    return true
  }
  req.resume()
  sendJson(res, 415, { error: 'Content-Type must be application/json' }, true)
  return false
}

export async function dispatchShoulderRequest(
  ctx: ShoulderRouteContext,
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  const hostCheck = validateRequestHost(ctx.getHostAllowlist(), req)
  if (!hostCheck.ok) {
    sendJson(res, hostCheck.status, { error: hostCheck.error })
    return
  }
  const parsed = parseOriginFormUrl(req.url)
  const routeMatch = parsed ? TOKEN_ROUTE_RE.exec(parsed.pathname) : null
  const rawSegment = routeMatch?.[1] ?? ''
  const rawToken = rawSegment.length > 0 && !rawSegment.includes('%') ? rawSegment : null
  const auth = rawToken ? ctx.registry.verifyToken(rawToken) : null
  if (!parsed || !routeMatch || !rawToken || !auth) {
    sendJson(res, 404, { error: 'Not found' })
    return
  }
  const method = (req.method ?? 'GET').toUpperCase()
  const subpath = routeMatch[2] ?? '/'

  if (subpath === '/') {
    if (requireMethod(res, method, 'GET')) {
      sendText(
        res,
        200,
        renderShoulderGuide({
          baseUrl: ctx.getBaseUrl(),
          role: auth.role,
          label: auth.session.label,
          expiresAt: auth.session.expiresAt,
          now: ctx.now()
        })
      )
    }
    return
  }
  if (subpath === '/status') {
    if (!requireMethod(res, method, 'GET')) {
      return
    }
    const targets = await ctx.adapter.listTargets(auth.session.id)
    const view: ShoulderSessionStatusView = {
      id: auth.session.id,
      label: auth.session.label,
      role: auth.role,
      createdAt: new Date(auth.session.createdAt).toISOString(),
      expiresAt: new Date(auth.session.expiresAt).toISOString(),
      ttlRemainingMs: Math.max(0, auth.session.expiresAt - ctx.now()),
      targets,
      ownedTargetIds: auth.session.ownedTargetIds,
      auditCount: auth.session.auditCount
    }
    sendJson(res, 200, view)
    return
  }
  if (subpath === '/snapshot') {
    if (!requireMethod(res, method, 'GET')) {
      return
    }
    const targetId = new URLSearchParams(parsed.query).get('targetId') ?? undefined
    if (targetId !== undefined && targetId.length > MAX_SHOULDER_TARGET_ID_CHARS) {
      sendJson(res, 400, { error: 'Invalid target id' })
      return
    }
    sendJson(
      res,
      200,
      await ctx.adapter.snapshot(auth.session.id, targetId ? { targetId } : undefined)
    )
    return
  }
  if (subpath === '/action') {
    if (
      requireMethod(res, method, 'POST') &&
      requireSameOrigin(req, res, hostCheck.host) &&
      requireWrite(ctx, auth, res, method, subpath, 'action.denied', rawToken) &&
      requireJsonBody(req, res)
    ) {
      await handleAction(ctx, req, res, auth, rawToken)
    }
    return
  }
  if (subpath === '/targets/open' && method === 'POST') {
    if (
      requireSameOrigin(req, res, hostCheck.host) &&
      requireWrite(ctx, auth, res, method, subpath, 'target.open.denied', rawToken) &&
      requireJsonBody(req, res)
    ) {
      await handleOpenTarget(ctx, req, res, auth, rawToken)
    }
    return
  }
  const targetMatch = SINGLE_TARGET_RE.exec(subpath)
  if (targetMatch) {
    const allow = subpath === '/targets/open' ? 'POST, DELETE' : 'DELETE'
    if (
      !requireMethod(res, method, 'DELETE', allow) ||
      !requireSameOrigin(req, res, hostCheck.host)
    ) {
      return
    }
    const decoded = decodeSegment(targetMatch[1]!)
    const auditSubpath =
      decoded && decoded.length > 0 ? `/targets/${decoded}` : '/targets/<invalid>'
    if (!requireWrite(ctx, auth, res, method, auditSubpath, 'target.close.denied', rawToken)) {
      return
    }
    if (!decoded || decoded.length === 0 || decoded.length > MAX_SHOULDER_TARGET_ID_CHARS) {
      sendJson(res, 400, { error: 'Invalid target id' })
      return
    }
    await handleCloseTarget(ctx, res, auth, auditSubpath, decoded, rawToken)
    return
  }
  if (subpath === '/audit') {
    if (
      requireMethod(res, method, 'GET') &&
      requireWrite(ctx, auth, res, method, subpath, 'audit.denied', rawToken)
    ) {
      sendJson(res, 200, { entries: ctx.registry.getAuditLog(auth.session.id) })
    }
    return
  }
  if (subpath === '/revoke') {
    if (
      requireMethod(res, method, 'POST') &&
      requireSameOrigin(req, res, hostCheck.host) &&
      requireWrite(ctx, auth, res, method, subpath, 'session.revoke.denied', rawToken)
    ) {
      recordShoulderAudit(ctx, auth, method, subpath, 'session.revoke', 200, rawToken)
      ctx.registry.revoke(auth.session.id)
      sendJson(res, 200, { ok: true, revoked: true })
    }
    return
  }
  sendJson(res, 404, { error: 'Not found' })
}
