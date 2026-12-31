// Original MIT clean-room tests for ephemeral over-the-shoulder sharing.

import * as http from 'node:http'
import * as net from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createShoulderHttpServer,
  createShoulderSessionRegistry,
  DEFAULT_SHOULDER_MAX_BODY_BYTES,
  MAX_SHOULDER_AUDIT_ENTRIES,
  MAX_SHOULDER_TTL_MS,
  renderShoulderGuide,
  SHOULDER_ORPHAN_GRACE_MS,
  type ShoulderActionRequest,
  type ShoulderOpenTargetRequest,
  type ShoulderServerHandle,
  type ShoulderTarget,
  type ShoulderTargetAdapter
} from '../index'

const BASE_TIME = 1_750_000_000_000

function createMockAdapter(now: () => number) {
  const targets = new Map<string, ShoulderTarget>([
    [
      'user-tab-1',
      { id: 'user-tab-1', kind: 'browser', label: 'User Tab', createdBySession: false }
    ]
  ])
  const actions: { sessionId: string; action: ShoulderActionRequest }[] = []
  const closed: { sessionId: string; targetId: string }[] = []
  let nextId = 1

  const adapter: ShoulderTargetAdapter = {
    listTargets: () => [...targets.values()],
    snapshot: (_sessionId, opts) => ({
      capturedAt: new Date(now()).toISOString(),
      targets: opts?.targetId
        ? [...targets.values()].filter((target) => target.id === opts.targetId)
        : [...targets.values()],
      data: { ok: true, filter: opts?.targetId ?? null }
    }),
    performAction: (sessionId, action) => {
      actions.push({ sessionId, action })
      return { handled: action.type }
    },
    openTarget: (_sessionId, request: ShoulderOpenTargetRequest) => {
      const id = `share-tab-${nextId++}`
      const target: ShoulderTarget = {
        id,
        kind: request.kind,
        label: request.label ?? `Target ${id}`,
        createdBySession: true,
        ...(request.url !== undefined ? { url: request.url } : {})
      }
      targets.set(id, target)
      return target
    },
    closeTarget: (sessionId, targetId) => {
      closed.push({ sessionId, targetId })
      targets.delete(targetId)
    }
  }

  return { adapter, targets, actions, closed }
}

function assertSecurityHeaders(res: Response): void {
  expect(res.headers.get('cache-control')).toBe('no-store')
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('referrer-policy')).toBe('no-referrer')
}

function sendChunkedPost(
  port: number,
  path: string,
  chunks: readonly string[]
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' }
      },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (part: string) => {
          body += part
        })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      }
    )
    req.on('error', reject)
    for (const chunk of chunks) {
      req.write(chunk)
    }
    req.end()
  })
}

const activeServers: ShoulderServerHandle[] = []

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop()
    await server?.dispose()
  }
})

describe('shoulder HTTP server and session registry', () => {
  it('enforces RO vs RW separation, renders role-scoped guides, and sets security headers', async () => {
    let clock = BASE_TIME
    const { adapter, actions } = createMockAdapter(() => clock)
    const server = await createShoulderHttpServer({ adapter, now: () => clock })
    activeServers.push(server)

    expect(server.host).toBe('127.0.0.1')
    expect(server.port).toBeGreaterThan(0)

    const grant = server.registry.createSession({ label: 'Pair Review' })
    expect(grant.readToken).not.toBe(grant.writeToken)
    expect(grant.readToken).toMatch(/^[A-Za-z0-9_-]{24}$/)
    expect(grant.writeToken).toMatch(/^[A-Za-z0-9_-]{24}$/)

    const roGuideRes = await fetch(server.urlForToken(grant.readToken))
    assertSecurityHeaders(roGuideRes)
    expect(roGuideRes.status).toBe(200)
    expect(roGuideRes.headers.get('content-type')).toContain('text/plain')
    const roGuide = await roGuideRes.text()
    expect(roGuide).toContain('READ-ONLY')
    expect(roGuide).toContain('GET    /<token>/status')
    expect(roGuide).not.toContain('POST   /<token>/action')
    expect(roGuide).not.toContain(grant.writeToken)
    expect(roGuide).not.toContain(grant.readToken)

    const rwGuideRes = await fetch(server.urlForToken(grant.writeToken))
    assertSecurityHeaders(rwGuideRes)
    const rwGuide = await rwGuideRes.text()
    expect(rwGuide).toContain('READ-WRITE')
    expect(rwGuide).toContain('POST   /<token>/action')
    expect(rwGuide).toContain('POST   /<token>/revoke')

    const roStatusRes = await fetch(`${server.urlForToken(grant.readToken)}status`)
    assertSecurityHeaders(roStatusRes)
    expect(roStatusRes.status).toBe(200)
    const roStatusText = await roStatusRes.text()
    expect(roStatusText).not.toContain(grant.writeToken)
    expect(roStatusText).not.toContain(grant.readToken)
    expect(roStatusText).not.toContain(grant.session.writeTokenId)
    expect(roStatusText).not.toContain(grant.session.readTokenId)
    const roStatus = JSON.parse(roStatusText) as { role: string; targets: ShoulderTarget[] }
    expect(roStatus.role).toBe('read')
    expect(roStatus.targets).toHaveLength(1)

    const roSnapRes = await fetch(
      `${server.urlForToken(grant.readToken)}snapshot?targetId=user-tab-1`
    )
    expect(roSnapRes.status).toBe(200)
    const roSnap = (await roSnapRes.json()) as { targets: ShoulderTarget[] }
    expect(roSnap.targets).toHaveLength(1)

    const deniedAction = await fetch(`${server.urlForToken(grant.readToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'click' })
    })
    assertSecurityHeaders(deniedAction)
    expect(deniedAction.status).toBe(403)
    expect(actions).toHaveLength(0)

    const deniedOpen = await fetch(`${server.urlForToken(grant.readToken)}targets/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'browser' })
    })
    expect(deniedOpen.status).toBe(403)

    const deniedDelete = await fetch(`${server.urlForToken(grant.readToken)}targets/user-tab-1`, {
      method: 'DELETE'
    })
    expect(deniedDelete.status).toBe(403)

    const deniedAudit = await fetch(`${server.urlForToken(grant.readToken)}audit`)
    expect(deniedAudit.status).toBe(403)

    const deniedRevoke = await fetch(`${server.urlForToken(grant.readToken)}revoke`, {
      method: 'POST'
    })
    expect(deniedRevoke.status).toBe(403)

    const okAction = await fetch(`${server.urlForToken(grant.writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: `echo:${grant.writeToken}`, targetId: 'user-tab-1' })
    })
    expect(okAction.status).toBe(200)
    expect(actions).toHaveLength(1)

    const auditRes = await fetch(`${server.urlForToken(grant.writeToken)}audit`)
    expect(auditRes.status).toBe(200)
    const auditText = await auditRes.text()
    expect(auditText).not.toContain(grant.writeToken)
    expect(auditText).not.toContain(grant.readToken)
    expect(auditText).toContain('<token>')
    const audit = JSON.parse(auditText) as { entries: { action: string; status: number }[] }
    expect(audit.entries.length).toBeGreaterThanOrEqual(6)

    const explicitGuide = renderShoulderGuide({
      baseUrl: server.baseUrl,
      role: 'read',
      label: 'Inline',
      expiresAt: clock + 65_000,
      now: clock,
      token: grant.readToken,
      includeTokenInExamples: true
    })
    expect(explicitGuide).toContain(`/${grant.readToken}/status`)
    expect(explicitGuide).toContain('1m 05s')
  })

  it('allows closing only share-owned targets and rejects user-owned or missing targets', async () => {
    const clock = BASE_TIME
    const { adapter, targets } = createMockAdapter(() => clock)
    const server = await createShoulderHttpServer({ adapter, now: () => clock })
    activeServers.push(server)
    const { writeToken } = server.registry.createSession()

    const openRes = await fetch(`${server.urlForToken(writeToken)}targets/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'preview', label: 'Temp Preview', url: 'http://127.0.0.1:3000' })
    })
    expect(openRes.status).toBe(201)
    const { target } = (await openRes.json()) as { target: ShoulderTarget }
    expect(target.createdBySession).toBe(true)

    const closeUser = await fetch(`${server.urlForToken(writeToken)}targets/user-tab-1`, {
      method: 'DELETE'
    })
    expect(closeUser.status).toBe(403)
    expect(targets.has('user-tab-1')).toBe(true)

    const closeMissing = await fetch(`${server.urlForToken(writeToken)}targets/does-not-exist`, {
      method: 'DELETE'
    })
    expect(closeMissing.status).toBe(404)

    const closeOwned = await fetch(`${server.urlForToken(writeToken)}targets/${target.id}`, {
      method: 'DELETE'
    })
    expect(closeOwned.status).toBe(200)
    expect(targets.has(target.id)).toBe(false)
  })

  it('returns 404 for invalid, mismatched-length, expired, and revoked tokens', async () => {
    let clock = BASE_TIME
    const { adapter } = createMockAdapter(() => clock)
    const server = await createShoulderHttpServer({ adapter, now: () => clock })
    activeServers.push(server)

    for (const bad of ['', 'short', 'x'.repeat(200), '0123456789abcdef01234567']) {
      const res = await fetch(`${server.baseUrl}/${bad}/status`)
      assertSecurityHeaders(res)
      expect(res.status).toBe(404)
    }

    const revoked = server.registry.createSession()
    const revokeRes = await fetch(`${server.urlForToken(revoked.writeToken)}revoke`, {
      method: 'POST'
    })
    expect(revokeRes.status).toBe(200)
    expect((await fetch(`${server.urlForToken(revoked.readToken)}status`)).status).toBe(404)
    expect((await fetch(`${server.urlForToken(revoked.writeToken)}status`)).status).toBe(404)

    const expiring = server.registry.createSession({ ttlMs: 10_000 })
    clock += 10_000
    expect((await fetch(`${server.urlForToken(expiring.readToken)}status`)).status).toBe(404)
    expect((await fetch(`${server.urlForToken(expiring.writeToken)}status`)).status).toBe(404)
  })

  it('rejects non-loopback hosts unless allowNonLoopback is explicitly true', async () => {
    const { adapter } = createMockAdapter(() => BASE_TIME)
    for (const host of ['', '0.0.0.0', '::', '192.168.1.50', '100.64.0.10', 'example.com']) {
      await expect(createShoulderHttpServer({ adapter, host })).rejects.toThrow(
        /non-loopback|allowNonLoopback/i
      )
    }

    const optedIn = await createShoulderHttpServer({
      adapter,
      host: '0.0.0.0',
      allowNonLoopback: true
    })
    activeServers.push(optedIn)
    expect(optedIn.port).toBeGreaterThan(0)
  })

  it('enforces bounded JSON body size for both content-length and chunked streams', async () => {
    const { adapter } = createMockAdapter(() => BASE_TIME)
    const server = await createShoulderHttpServer({ adapter, now: () => BASE_TIME })
    activeServers.push(server)
    const { writeToken } = server.registry.createSession()

    const oversized = JSON.stringify({
      type: 'big',
      payload: { data: 'a'.repeat(DEFAULT_SHOULDER_MAX_BODY_BYTES + 64) }
    })
    const res = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: oversized
    })
    assertSecurityHeaders(res)
    expect(res.status).toBe(413)

    const smallServer = await createShoulderHttpServer({
      adapter,
      now: () => BASE_TIME,
      maxBodyBytes: 64
    })
    activeServers.push(smallServer)
    const smallGrant = smallServer.registry.createSession()
    const chunked = await sendChunkedPost(smallServer.port, `/${smallGrant.writeToken}/action`, [
      '{"type":"chunk","payload":{"a":"',
      'b'.repeat(80),
      '"}}'
    ])
    expect(chunked.status).toBe(413)

    const badJson = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json'
    })
    expect(badJson.status).toBe(400)
  })

  it('clamps TTL, bounds audit ring buffer, sweeps orphans after grace period, and disposes cleanly', async () => {
    let clock = BASE_TIME
    const sweptEvents: { sessionId: string; ownedTargetIds: readonly string[] }[] = []
    const { adapter, closed, targets } = createMockAdapter(() => clock)
    const server = await createShoulderHttpServer({
      adapter,
      now: () => clock,
      registryOptions: { onOrphanSwept: (entry) => sweptEvents.push(entry) }
    })
    activeServers.push(server)

    expect(() => server.registry.createSession({ ttlMs: 0 })).toThrow(RangeError)
    const clamped = server.registry.createSession({ ttlMs: MAX_SHOULDER_TTL_MS * 3 })
    expect(clamped.session.expiresAt - clamped.session.createdAt).toBe(MAX_SHOULDER_TTL_MS)

    for (let i = 0; i < MAX_SHOULDER_AUDIT_ENTRIES + 5; i++) {
      server.registry.recordAudit(clamped.session.id, {
        role: 'write',
        tokenId: clamped.session.writeTokenId,
        method: 'POST',
        path: '/<token>/action',
        action: `op-${i}`,
        status: 200
      })
    }
    const log = server.registry.getAuditLog(clamped.session.id)
    expect(log).toHaveLength(MAX_SHOULDER_AUDIT_ENTRIES)
    expect(log[0]?.seq).toBe(6)
    expect(log.at(-1)?.seq).toBe(MAX_SHOULDER_AUDIT_ENTRIES + 5)

    const shortGrant = server.registry.createSession({ ttlMs: 5_000 })
    const opened = await fetch(`${server.urlForToken(shortGrant.writeToken)}targets/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'terminal', label: 'Orphan Term' })
    })
    const { target } = (await opened.json()) as { target: ShoulderTarget }

    clock += 5_000 + SHOULDER_ORPHAN_GRACE_MS - 1
    expect(server.registry.sweepOrphans()).toHaveLength(0)

    clock += 1
    const swept = server.registry.sweepOrphans()
    expect(swept).toEqual([{ sessionId: shortGrant.session.id, ownedTargetIds: [target.id] }])
    expect(sweptEvents).toHaveLength(1)
    expect(closed).toContainEqual({ sessionId: shortGrant.session.id, targetId: target.id })
    expect(targets.has('user-tab-1')).toBe(true)

    const onDisconnectSweep = vi.fn()
    const extRegistry = createShoulderSessionRegistry({
      now: () => clock,
      onOrphanSwept: onDisconnectSweep
    })
    const disc = extRegistry.createSession({ ttlMs: 60 * 60 * 1000 })
    expect(extRegistry.markDisconnected(disc.session.id)).toBe(true)
    clock += SHOULDER_ORPHAN_GRACE_MS - 10
    expect(extRegistry.verifyToken(disc.readToken)?.role).toBe('read')
    clock += 20
    expect(extRegistry.sweepOrphans()).toHaveLength(0)
    expect(extRegistry.markDisconnected(disc.session.id)).toBe(true)
    clock += SHOULDER_ORPHAN_GRACE_MS
    expect(extRegistry.sweepOrphans()).toHaveLength(1)
    expect(onDisconnectSweep).toHaveBeenCalledTimes(1)

    const extServer = await createShoulderHttpServer({
      adapter,
      registry: extRegistry,
      now: () => clock
    })
    const extGrant = extRegistry.createSession()
    await extServer.dispose()
    expect(extRegistry.verifyToken(extGrant.readToken)).not.toBeNull()
    extRegistry.dispose()
    expect(extRegistry.size()).toBe(0)

    const url = `${server.baseUrl}/any/status`
    await server.dispose()
    await server.dispose()
    expect(server.registry.size()).toBe(0)
    await expect(fetch(url)).rejects.toThrow()
  })

  it('enforces Host, allowedHosts, Origin, Sec-Fetch-Site, Content-Type, and Allow headers', async () => {
    const { adapter, actions } = createMockAdapter(() => BASE_TIME)
    const server = await createShoulderHttpServer({
      adapter,
      now: () => BASE_TIME,
      allowedHosts: ['studio.tail1234.ts.net']
    })
    activeServers.push(server)
    const { readToken, writeToken } = server.registry.createSession()
    const sendRaw = (raw: string): Promise<string> =>
      new Promise((resolve, reject) => {
        const socket = net.createConnection({ host: '127.0.0.1', port: server.port })
        const chunks: Buffer[] = []
        socket.on('connect', () => socket.write(raw))
        socket.on('data', (chunk) => chunks.push(chunk))
        socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        socket.on('error', reject)
      })

    expect(
      await sendRaw(
        `GET /${readToken}/status HTTP/1.1\r\nHost: evil.com\r\nConnection: close\r\n\r\n`
      )
    ).toMatch(/^HTTP\/1\.1 403 /)
    expect(await sendRaw(`GET /${readToken}/status HTTP/1.0\r\n\r\n`)).toMatch(/^HTTP\/1\.1 400 /)
    expect(
      await sendRaw(
        `GET /${readToken}/status HTTP/1.1\r\nHost: studio.tail1234.ts.net\r\nConnection: close\r\n\r\n`
      )
    ).toMatch(/^HTTP\/1\.1 200 /)

    const crossOrigin = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil.com',
        'Sec-Fetch-Site': 'cross-site',
        'Content-Type': 'application/json'
      },
      body: '{"type":"x"}'
    })
    expect(crossOrigin.status).toBe(403)

    const sameSite = await fetch(`${server.urlForToken(writeToken)}revoke`, {
      method: 'POST',
      headers: { 'Sec-Fetch-Site': 'same-site' }
    })
    expect(sameSite.status).toBe(403)

    const plainText = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{"type":"x"}'
    })
    expect(plainText.status).toBe(415)

    const sameOriginTailscale = await sendRaw(
      `POST /${writeToken}/action HTTP/1.1\r\nHost: studio.tail1234.ts.net\r\nOrigin: https://studio.tail1234.ts.net\r\nSec-Fetch-Site: same-origin\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: 13\r\nConnection: close\r\n\r\n{"type":"ok"}`
    )
    expect(sameOriginTailscale).toMatch(/^HTTP\/1\.1 200 /)
    expect(actions).toHaveLength(1)

    const methodNotAllowed = await fetch(`${server.urlForToken(writeToken)}targets/open`)
    expect(methodNotAllowed.status).toBe(405)
    expect(methodNotAllowed.headers.get('allow')).toBe('POST, DELETE')

    const roBadPct = await fetch(`${server.urlForToken(readToken)}targets/%E0%A4%A`, {
      method: 'DELETE'
    })
    expect(roBadPct.status).toBe(403)

    for (const trick of [
      `//evil.com/${readToken}/status`,
      `/\\evil.com/${readToken}/status`,
      `/${readToken}\\status`,
      `/${readToken}/../${writeToken}/status`,
      `/${readToken}/%2e%2e/${writeToken}/status`,
      `http://evil.com/${readToken}/status`,
      `/%${readToken.charCodeAt(0).toString(16).padStart(2, '0')}${readToken.slice(1)}/status`
    ]) {
      const resp = await sendRaw(
        `GET ${trick} HTTP/1.1\r\nHost: 127.0.0.1:${server.port}\r\nConnection: close\r\n\r\n`
      )
      expect(resp, trick).toMatch(/^HTTP\/1\.1 404 /)
    }
  })

  it('re-checks token after body read (TOCTOU) and validates payload schemes, keys, and lengths', async () => {
    const { adapter, actions } = createMockAdapter(() => BASE_TIME)
    const server = await createShoulderHttpServer({ adapter, now: () => BASE_TIME })
    activeServers.push(server)

    for (const endpoint of ['action', 'targets/open'] as const) {
      const grant = server.registry.createSession()
      const payload = endpoint === 'action' ? '{"type":"late"}' : '{"kind":"browser"}'
      let onVerified: (() => void) | undefined
      const verified = new Promise<void>((resolve) => {
        onVerified = resolve
      })
      const origVerify = server.registry.verifyToken
      server.registry.verifyToken = (token) => {
        const result = origVerify(token)
        if (token === grant.writeToken && result !== null) {
          onVerified?.()
        }
        return result
      }
      const socket = net.createConnection({ host: '127.0.0.1', port: server.port })
      const chunks: Buffer[] = []
      const done = new Promise<string>((resolve, reject) => {
        socket.on('data', (chunk) => chunks.push(chunk))
        socket.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        socket.on('error', reject)
      })
      await new Promise<void>((resolve) => socket.once('connect', resolve))
      socket.write(
        `POST /${grant.writeToken}/${endpoint} HTTP/1.1\r\nHost: 127.0.0.1:${server.port}\r\nContent-Type: application/json\r\nContent-Length: ${payload.length}\r\nConnection: close\r\n\r\n${payload.slice(0, 5)}`
      )
      await verified
      server.registry.verifyToken = origVerify
      server.registry.revoke(grant.session.id)
      socket.write(payload.slice(5))
      expect(await done).toMatch(/^HTTP\/1\.1 404 /)
    }
    expect(actions).toHaveLength(0)

    const { writeToken } = server.registry.createSession()
    const jsUrl = await fetch(`${server.urlForToken(writeToken)}targets/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'browser', url: 'javascript:alert(1)' })
    })
    expect(jsUrl.status).toBe(400)

    const hugeType = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 't'.repeat(200) })
    })
    expect(hugeType.status).toBe(400)

    const protoRes = await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"type":"proto","payload":{"__proto__":{"p":1},"constructor":{"c":2},"prototype":{"r":3},"ok":1}}'
    })
    expect(protoRes.status).toBe(200)
    const received = actions.at(-1)?.action.payload ?? {}
    expect(Object.hasOwn(received, '__proto__')).toBe(false)
    expect(Object.hasOwn(received, 'constructor')).toBe(false)
    expect(Object.hasOwn(received, 'prototype')).toBe(false)
    expect(received.ok).toBe(1)
  })

  it('redacts cross-session and percent-encoded tokens and prevents RO 403 audit eviction', async () => {
    const { adapter } = createMockAdapter(() => BASE_TIME)
    const server = await createShoulderHttpServer({ adapter, now: () => BASE_TIME })
    activeServers.push(server)
    const { readToken, writeToken } = server.registry.createSession()
    const encRw = `%${writeToken.charCodeAt(0).toString(16).padStart(2, '0')}${writeToken.slice(1)}`

    await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'rw-sentinel-op' })
    })
    await fetch(`${server.urlForToken(writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: `ro:${readToken}`, targetId: `tid:${readToken}` })
    })
    await fetch(`${server.urlForToken(readToken)}targets/${writeToken}`, { method: 'DELETE' })
    await fetch(`${server.urlForToken(writeToken)}targets/${encRw}`, { method: 'DELETE' })

    for (let i = 0; i < MAX_SHOULDER_AUDIT_ENTRIES + 5; i++) {
      await fetch(`${server.urlForToken(readToken)}action`, { method: 'POST' })
    }

    const auditText = await (await fetch(`${server.urlForToken(writeToken)}audit`)).text()
    expect(auditText).toContain('rw-sentinel-op')
    expect(auditText).not.toContain(readToken)
    expect(auditText).not.toContain(writeToken)
    expect(auditText).not.toContain(encRw)
  })

  it('isolates sync closeTarget throws, handles concurrent delete, targets/open delete, dispose drain, and option bounds', async () => {
    let clock = BASE_TIME
    const closedIds: string[] = []
    let releaseClose: (() => void) | undefined
    let onCloseStarted: (() => void) | undefined
    const closeStarted = new Promise<void>((resolve) => {
      onCloseStarted = resolve
    })
    let releaseOpen: ((target: ShoulderTarget) => void) | undefined
    let onOpenStarted: (() => void) | undefined
    const openStarted = new Promise<void>((resolve) => {
      onOpenStarted = resolve
    })
    let closeCalls = 0
    const base = createMockAdapter(() => clock).adapter
    const adapter: ShoulderTargetAdapter = {
      ...base,
      performAction: (_sid, action) => {
        if (action.type === 'boom') {
          throw new Error('secret-adapter-err')
        }
        if (action.type === 'bigint') {
          return { n: 1n }
        }
        return { ok: true }
      },
      openTarget: () =>
        new Promise<ShoulderTarget>((resolve) => {
          releaseOpen = resolve
          onOpenStarted?.()
        }),
      closeTarget: (_sid, targetId) => {
        closedIds.push(targetId)
        if (targetId === 't1' || targetId === 'rollback-t' || targetId === 'disp-1') {
          throw new Error('sync close boom')
        }
        if (targetId === 'race-t') {
          closeCalls += 1
          onCloseStarted?.()
          return new Promise<void>((resolve) => {
            releaseClose = resolve
          })
        }
        return undefined
      }
    }

    const server = await createShoulderHttpServer({
      adapter,
      now: () => clock,
      registryOptions: {
        orphanGraceMs: 0,
        onOrphanSwept: (entry) => {
          if (entry.ownedTargetIds.includes('t1')) {
            throw new Error('hook boom')
          }
        }
      }
    })
    activeServers.push(server)

    const gErr = server.registry.createSession({ initialOwnedTargetIds: ['race-t', 'open'] })
    const boomRes = await fetch(`${server.urlForToken(gErr.writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"type":"boom"}'
    })
    expect(boomRes.status).toBe(500)
    expect(await boomRes.text()).not.toContain('secret-adapter-err')
    const bigRes = await fetch(`${server.urlForToken(gErr.writeToken)}action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"type":"bigint"}'
    })
    expect(bigRes.status).toBe(500)
    const errAudit = server.registry
      .getAuditLog(gErr.session.id)
      .map((e) => `${e.action}:${e.status}`)
    expect(errAudit).toEqual(['boom:500', 'bigint:500'])

    const d1 = fetch(`${server.urlForToken(gErr.writeToken)}targets/race-t`, { method: 'DELETE' })
    await closeStarted
    const d2 = await fetch(`${server.urlForToken(gErr.writeToken)}targets/race-t`, {
      method: 'DELETE'
    })
    releaseClose?.()
    expect((await d1).status).toBe(200)
    expect(d2.status).toBe(409)
    expect(closeCalls).toBe(1)

    expect(
      (await fetch(`${server.urlForToken(gErr.writeToken)}targets/open`, { method: 'DELETE' }))
        .status
    ).toBe(200)

    const gRace = server.registry.createSession()
    const openPromise = fetch(`${server.urlForToken(gRace.writeToken)}targets/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"kind":"browser"}'
    })
    await openStarted
    server.registry.revoke(gRace.session.id)
    releaseOpen?.({ id: 'rollback-t', kind: 'browser', label: 'r', createdBySession: true })
    expect((await openPromise).status).toBe(404)

    server.registry.createSession({ ttlMs: 10, initialOwnedTargetIds: ['t1', 't2'] })
    server.registry.createSession({ ttlMs: 10, initialOwnedTargetIds: ['t3'] })
    clock += 20
    expect(() => server.registry.sweepOrphans()).not.toThrow()
    expect(closedIds).toEqual(expect.arrayContaining(['t1', 't2', 't3']))

    server.registry.createSession({ initialOwnedTargetIds: ['disp-1', 'disp-2'] })
    await server.dispose()
    expect(closedIds).toEqual(expect.arrayContaining(['disp-1', 'disp-2']))

    let t = BASE_TIME
    const reg = createShoulderSessionRegistry({ now: () => t, orphanGraceMs: 100 })
    const disc = reg.createSession({ ttlMs: 10_000 })
    reg.markDisconnected(disc.session.id)
    t += 500
    expect(reg.verifyToken(disc.readToken)).toBeNull()
    expect(reg.sweepOrphans()).toHaveLength(1)
    reg.dispose()

    await expect(
      createShoulderHttpServer({ adapter: base, maxBodyBytes: Number.NaN })
    ).rejects.toThrow(RangeError)
    await expect(
      createShoulderHttpServer({ adapter: base, maxBodyBytes: Number.POSITIVE_INFINITY })
    ).rejects.toThrow(RangeError)
    await expect(createShoulderHttpServer({ adapter: base, host: '::1%lo' })).rejects.toThrow()
    expect(() => createShoulderSessionRegistry({ maxAuditEntries: Number.NaN })).toThrow(RangeError)
    expect(() =>
      createShoulderSessionRegistry({ maxAuditEntries: Number.POSITIVE_INFINITY })
    ).toThrow(RangeError)
    expect(() => createShoulderSessionRegistry({ orphanGraceMs: Number.NaN })).toThrow(RangeError)
    expect(() => createShoulderSessionRegistry({ defaultTtlMs: Number.POSITIVE_INFINITY })).toThrow(
      RangeError
    )
  })
})
