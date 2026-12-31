import { DurableObject } from 'cloudflare:workers'
import { getSandbox, Sandbox } from '@cloudflare/sandbox'

export { Sandbox }

type SandboxMetadata = {
  id: string
  name: string
  state: 'on' | 'asleep'
  size: string
  labels: Record<string, string>
  awakeSince: number | null
  sleepsAt: number | null
}

export type Env = {
  Sandbox: DurableObjectNamespace<Sandbox>
  SANDBOX_REGISTRY: DurableObjectNamespace<SandboxRegistry>
  SANDBOX_AUTH_TOKEN: string
  ACCOUNT_ID?: string
}

export class SandboxRegistry extends DurableObject {
  async list(): Promise<SandboxMetadata[]> {
    const entries = await this.ctx.storage.list<SandboxMetadata>({ prefix: 'sbx:' })
    return [...entries.values()]
  }

  async put(record: SandboxMetadata): Promise<void> {
    await this.ctx.storage.put(`sbx:${record.id}`, record)
  }

  async get(id: string): Promise<SandboxMetadata | null> {
    return (await this.ctx.storage.get<SandboxMetadata>(`sbx:${id}`)) ?? null
  }

  async remove(id: string): Promise<boolean> {
    return this.ctx.storage.delete(`sbx:${id}`)
  }
}

async function isAuthorized(request: Request, expectedToken: string): Promise<boolean> {
  if (!expectedToken) {
    return false
  }
  const header = request.headers.get('Authorization') ?? ''
  if (!header.startsWith('Bearer ')) {
    return false
  }
  const provided = header.slice('Bearer '.length).trim()
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expectedToken))
  ])
  const viewA = new Uint8Array(a)
  const viewB = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < viewA.length; i += 1) {
    diff |= viewA[i] ^ viewB[i]
  }
  return diff === 0
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value)) : {}
}

function asStringRecord(value: unknown): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [k, v] of Object.entries(asObject(value))) {
    if (typeof v === 'string') {
      result[k] = v
    }
  }
  return result
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!(await isAuthorized(request, env.SANDBOX_AUTH_TOKEN))) {
      return json({ error: 'Unauthorized' }, 401)
    }
    const url = new URL(request.url)
    const registry = env.SANDBOX_REGISTRY.get(env.SANDBOX_REGISTRY.idFromName('default'))

    if (request.method === 'GET' && url.pathname === '/v1/health') {
      return json({ ok: true, accountId: env.ACCOUNT_ID ?? 'cloudflare-sandbox' })
    }

    if (request.method === 'GET' && url.pathname === '/v1/sandboxes') {
      return json({ sandboxes: await registry.list() })
    }

    if (request.method === 'POST' && url.pathname === '/v1/sandboxes') {
      const body = asObject(await request.json())
      const rawId = typeof body.id === 'string' ? body.id : `cf-${crypto.randomUUID().slice(0, 12)}`
      const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '')
      const sandbox = getSandbox(env.Sandbox, id)
      await sandbox.exec('mkdir -p /workspace')
      const now = Date.now()
      const sleepAfterSeconds =
        typeof body.sleepAfterSeconds === 'number' && body.sleepAfterSeconds > 0
          ? body.sleepAfterSeconds
          : null
      const record: SandboxMetadata = {
        id,
        name: typeof body.name === 'string' && body.name ? body.name : id,
        state: 'on',
        size: typeof body.size === 'string' && body.size ? body.size : 'default',
        labels: asStringRecord(body.labels),
        awakeSince: now,
        sleepsAt: sleepAfterSeconds ? now + sleepAfterSeconds * 1000 : null
      }
      await registry.put(record)
      return json(record, 201)
    }

    const match = /^\/v1\/sandboxes\/([^/]+)(?:\/(sleep|wake|files|exec|connect))?$/.exec(
      url.pathname
    )
    if (!match) {
      return json({ error: 'Not found' }, 404)
    }
    const id = decodeURIComponent(match[1])
    const action = match[2]
    const sandbox = getSandbox(env.Sandbox, id)

    if (!action && request.method === 'DELETE') {
      await sandbox.destroy()
      const removed = await registry.remove(id)
      return removed ? new Response(null, { status: 204 }) : json({ error: 'Not found' }, 404)
    }

    if (action === 'sleep' && request.method === 'POST') {
      await sandbox.destroy()
      const existing = await registry.get(id)
      if (existing) {
        await registry.put({ ...existing, state: 'asleep', awakeSince: null, sleepsAt: null })
      }
      return json({ ok: true })
    }

    if (action === 'wake' && request.method === 'POST') {
      await sandbox.exec('mkdir -p /workspace')
      const existing = await registry.get(id)
      if (existing) {
        await registry.put({ ...existing, state: 'on', awakeSince: Date.now() })
      }
      return json({ ok: true })
    }

    if (action === 'files' && request.method === 'PUT') {
      const targetPath = url.searchParams.get('path')
      if (!targetPath) {
        return json({ error: 'Missing path query parameter' }, 400)
      }
      const bytes = new Uint8Array(await request.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i])
      }
      await sandbox.writeFile(targetPath, btoa(binary), { encoding: 'base64' })
      return json({ ok: true })
    }

    if (action === 'exec' && request.method === 'POST') {
      const body = asObject(await request.json())
      if (typeof body.command !== 'string' || !body.command) {
        return json({ error: 'Missing command' }, 400)
      }
      const envMap = asStringRecord(body.env)
      const timeoutSeconds = typeof body.timeoutSeconds === 'number' ? body.timeoutSeconds : 300
      const result = await sandbox.exec(body.command, {
        ...(Object.keys(envMap).length > 0 ? { env: envMap } : {}),
        timeout: timeoutSeconds * 1000
      })
      return json({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        timedOut: false
      })
    }

    if (action === 'connect' && request.method === 'POST') {
      const body = asObject(await request.json())
      const projectRoot =
        typeof body.projectRoot === 'string' && body.projectRoot ? body.projectRoot : '/workspace'
      const quotedRoot = JSON.stringify(projectRoot)
      const result = await sandbox.exec(
        `(ceruden-ide serve --recipe-json --project-root ${quotedRoot} --port 0 || ceru serve --recipe-json --project-root ${quotedRoot} --port 0)`
      )
      if (result.exitCode !== 0) {
        return json({ error: result.stderr || 'Failed to start ceruden-ide serve in sandbox' }, 500)
      }
      const lastLine = result.stdout.trim().split(/\r?\n/).at(-1) ?? '{}'
      const parsed = asObject(JSON.parse(lastLine))
      const connection = asObject(parsed.connection)
      const pairingCode =
        typeof parsed.pairingCode === 'string'
          ? parsed.pairingCode
          : typeof connection.pairingCode === 'string'
            ? connection.pairingCode
            : null
      if (!pairingCode) {
        return json({ error: 'ceruden-ide serve did not emit a pairingCode' }, 500)
      }
      return json({ pairingCode, projectRoot })
    }

    return json({ error: 'Method not allowed' }, 405)
  }
}
