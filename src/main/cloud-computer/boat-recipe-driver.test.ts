import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BoatApiClient } from './boat-api-client'
import { BoatRecipeDriver } from './boat-recipe-driver'
import { createAccountLedger } from './cloud-computer-files'
import { folderName, parseEndpoint, parseHostKey } from './boat-recipe-values'
import { portableOriginUrl } from './cloud-computer-project-copy'

const run = promisify(execFile)
const HOST_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAABAgMEBQYHCAkKCwwNDg8QERITFBUWFxgZGhscHR4f'

type Machine = { id: string; state: string; labels: Record<string, string>; ttl: number | null }

/** Boat's documented answers over real HTTP; commands run in a local shell. */
class StandInBoat {
  machines = new Map<string, Machine>()
  calls: string[] = []
  trial = false
  startTtl: number | null = null
  failCommands = false
  refuseDelete = false
  readonly server: Server
  constructor(private readonly home: string) {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = []
      request.on('data', (chunk: Buffer) => chunks.push(chunk))
      request.on('end', () => {
        void this.answer(
          request.method ?? '',
          request.url ?? '',
          request.headers,
          Buffer.concat(chunks)
        ).then(([status, body]) => {
          response.writeHead(status, { 'content-type': 'application/json' })
          response.end(JSON.stringify(body))
        })
      })
    })
  }

  get base(): string {
    const address = this.server.address()
    if (!address || typeof address === 'string') {
      throw new Error('stand-in server is not listening')
    }
    return `http://127.0.0.1:${address.port}`
  }

  private async answer(
    method: string,
    rawUrl: string,
    headers: NodeJS.Dict<string | string[]>,
    body: Buffer
  ): Promise<[number, unknown]> {
    const url = new URL(rawUrl, 'http://boat')
    if (url.pathname === '/put') {
      await writeFile(join(this.home, url.searchParams.get('name') ?? ''), body)
      return [headers.authorization ? 400 : 200, {}]
    }
    const json = body.length > 0 ? JSON.parse(body.toString()) : {}
    const [, , id, action] = url.pathname.split('/')
    this.calls.push(`${method} ${action ?? (id ? 'one' : 'all')}`)
    const account = headers.authorization?.toString().replace('Bearer boat_', '')
    if (account !== 'test' && account !== 'other') {
      return [401, { ok: false, code: 'unauthorized', message: 'no' }]
    }
    if (url.pathname === '/me') {
      return [200, { user: { id: account } }]
    }
    if (!id && method === 'GET') {
      const [key, value] = (url.searchParams.get('label') ?? '').split('=')
      const found = [...this.machines.values()].filter(
        (machine) => account === 'test' && machine.labels[key] === value
      )
      return [200, { sandboxes: found }]
    }
    if (this.trial && 'ttlSeconds' in json && !(json.ttlSeconds <= 7200)) {
      return [403, { ok: false, code: 'trial_auto_stop_required', message: 'trial' }]
    }
    if (!id) {
      const machine = {
        id: 'box1',
        state: 'provisioning',
        labels: json.labels,
        ttl: json.ttlSeconds
      }
      this.machines.set(machine.id, machine)
      this.startTtl = machine.ttl
      return [202, { sandbox: machine }]
    }
    const machine = account === 'test' ? this.machines.get(id) : undefined
    if (!machine) {
      return [404, { ok: false, code: 'not_found', message: 'gone' }]
    }
    if (!action) {
      if (method === 'DELETE') {
        if (this.refuseDelete || headers['x-ascii-confirm-delete'] !== id) {
          return [400, { ok: false, code: 'refused', message: 'refused' }]
        }
        this.machines.delete(id)
        return [202, {}]
      }
      if (method === 'PATCH') {
        machine.ttl = json.ttlSeconds
      }
      const answer = { ...machine }
      // Each look moves a change along, as polling the real one does.
      machine.state = machine.state === 'archiving' ? 'archived' : machine.state
      machine.state = machine.state === 'provisioning' ? 'ready' : machine.state
      return [200, { sandbox: answer }]
    }
    if (action === 'stop') {
      machine.state = 'archiving'
      return [202, {}]
    }
    if (action === 'resume') {
      machine.state = 'provisioning'
      machine.ttl = json.ttlSeconds
      return [202, {}]
    }
    if (action === 'sshkey') {
      return [200, { sshEndpoint: '203.0.113.7:2222', sshUser: 'user', hostKey: HOST_KEY }]
    }
    if (action === 'files') {
      const name = String(json.path).replace('/tmp/', '')
      return [200, { url: `${this.base}/put?name=${encodeURIComponent(name)}` }]
    }
    if (this.failCommands) {
      return [200, { exitCode: 1, stderr: 'disk full' }]
    }
    // The machine's /tmp and /home/user both live in this test's folder.
    const local = (value: string): string =>
      value.replaceAll('/tmp/', `${this.home}/`).replaceAll('/home/user/', `${this.home}/`)
    const env = Object.fromEntries(
      Object.entries(json.env).map(([key, value]) => [key, local(String(value))])
    )
    try {
      await run('bash', ['-c', local(json.command)], {
        env: { PATH: process.env.PATH, HOME: this.home, ...env }
      })
      return [200, { exitCode: 0, stdout: '', stderr: '' }]
    } catch (error) {
      return [200, { exitCode: 1, stderr: String(error) }]
    }
  }
}

let root = ''
let repo = ''
let boat: StandInBoat
const trusted: unknown[] = []

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await run('git', args, { cwd })).stdout.trim()
}

function driver(key = 'boat_test'): BoatRecipeDriver {
  return new BoatRecipeDriver(repo, {
    client: async () => new BoatApiClient(key, { base: boat.base, fetch }),
    preferences: async () => ({ size: 'default', stopAfterHours: 8, shareGitHubSignIn: false }),
    gitHubToken: async () => null,
    sshKey: async () => ({ privateKeyPath: '/keys/id', publicKey: 'ssh-ed25519 AAAA ceruden' }),
    trustHostKey: async (query) => trusted.push(query),
    accounts: createAccountLedger(root),
    pollMs: 1
  })
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ceruden-boat-'))
  repo = join(root, 'my app')
  trusted.length = 0
  await run('git', ['init', '-q', '-b', 'main', repo])
  await writeFile(join(repo, 'a.txt'), 'one')
  await git(repo, 'config', 'user.name', 'Ada')
  await git(repo, 'config', 'user.email', 'ada@example.com')
  await git(repo, 'add', '.')
  await git(repo, 'commit', '-qm', 'first')
  await git(repo, 'branch', 'feature/x')
  await git(repo, 'remote', 'add', 'origin', 'https://ada:secret@github.com/acme/app.git')
  await git(repo, 'update-ref', 'refs/remotes/origin/main', 'HEAD')
  await git(repo, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main')
  boat = new StandInBoat(root)
  await new Promise<void>((resolve) => boat.server.listen(0, '127.0.0.1', resolve))
})

afterEach(async () => {
  await new Promise((resolve) => boat.server.close(resolve))
  await rm(root, { recursive: true, force: true })
})

describe('cloud computer on Boat', () => {
  it('creates, sleeps, wakes and deletes one machine with the whole project on it', async () => {
    const created = await driver().runCreate({ context: { instanceId: 'i-1' } })
    if (!created.ok) {
      throw new Error(created.error)
    }
    expect(created.result).toMatchObject({
      connection: {
        type: 'ssh',
        projectRoot: '/home/user/my-app',
        target: { host: '203.0.113.7', port: 2222, username: 'user', identitiesOnly: true }
      },
      userData: { provider: 'boat', sandboxId: 'box1' }
    })
    expect(trusted).toMatchObject([{ host: '203.0.113.7', port: 2222, keyType: 'ssh-ed25519' }])

    const copy = join(root, 'my-app')
    expect(await readFile(join(copy, 'a.txt'), 'utf8')).toBe('one')
    expect(await git(copy, 'status', '--porcelain', '--branch')).toBe('## main...origin/main')
    expect(await git(copy, 'rev-parse', 'feature/x')).toBe(await git(repo, 'rev-parse', 'HEAD'))
    // The password in the local remote must not travel.
    expect(await git(copy, 'remote', 'get-url', 'origin')).toBe('https://github.com/acme/app.git')

    // A create cut off by a crash must stop on its own long before the user's own limit.
    expect(boat.startTtl).toBe(7200)
    expect(boat.machines.get('box1')?.ttl).toBe(8 * 3600)

    const step = { context: created.context, recipeResult: created.result }
    expect(await driver().runSuspend(step)).toMatchObject({ ok: true })
    expect(boat.machines.get('box1')?.state).toBe('archived')

    expect(await driver().runResume(step)).toMatchObject({ ok: true, skipped: false })
    expect(boat.machines.get('box1')).toMatchObject({ state: 'ready', ttl: 8 * 3600 })
    expect(trusted).toHaveLength(2)

    expect(await driver().runDestroy(step)).toMatchObject({ ok: true })
    expect(boat.machines.size).toBe(0)
    expect(await driver().runDestroy(step)).toMatchObject({ ok: true })
  })

  it('deletes the machine when the project can’t be copied', async () => {
    boat.failCommands = true
    let leftBehind = false
    const result = await driver().runCreate({
      context: { instanceId: 'i-2' },
      onSpawn: () => (leftBehind = true)
    })
    expect(result).toMatchObject({ ok: false, error: 'disk full' })
    expect(boat.machines.size).toBe(0)
    expect(leftBehind).toBe(false)
  })

  it('reports a machine it could not delete, and finds it again by label', async () => {
    boat.failCommands = true
    boat.refuseDelete = true
    let leftBehind = false
    const failed = await driver().runCreate({
      context: { instanceId: 'i-3' },
      onSpawn: () => (leftBehind = true)
    })
    expect(failed.ok).toBe(false)
    expect(leftBehind).toBe(true)
    boat.refuseDelete = false
    expect(await driver().runDestroy({ context: failed.context })).toMatchObject({ ok: true })
    expect(boat.machines.size).toBe(0)
  })

  it('deletes the machine when the user cancels while it starts', async () => {
    const controller = new AbortController()
    const result = await driver().runCreate({
      context: { instanceId: 'i-4' },
      signal: controller.signal,
      onStderr: (line) => line.startsWith('Copying') && controller.abort()
    })
    expect(result).toMatchObject({ ok: false, errorCode: 'provisionCancelled' })
    expect(boat.machines.size).toBe(0)
  })

  it('never calls a computer deleted because the key is for another account', async () => {
    const created = await driver().runCreate({ context: { instanceId: 'i-7' } })
    if (!created.ok) {
      throw new Error(created.error)
    }
    const withResult = { context: created.context, recipeResult: created.result }
    for (const step of [withResult, { context: created.context }]) {
      expect(await driver('boat_other').runDestroy(step)).toMatchObject({
        ok: false,
        errorCode: 'cloudComputerOtherAccount'
      })
    }
    expect(boat.machines.size).toBe(1)
    expect(await driver().runDestroy(withResult)).toMatchObject({ ok: true })
    expect(boat.machines.size).toBe(0)
  })

  it('falls back to the longest time a free trial allows', async () => {
    boat.trial = true
    const result = await driver().runCreate({ context: { instanceId: 'i-5' } })
    expect(result.ok).toBe(true)
    expect(boat.machines.get('box1')?.ttl).toBe(7200)
  })

  it('starts nothing with a refused key', async () => {
    const result = await driver('boat_old').runCreate({ context: { instanceId: 'i-6' } })
    expect(result).toMatchObject({ ok: false, errorCode: 'cloudComputerKeyRejected' })
  })
})

describe('what Boat and Git hand over', () => {
  it('reads endpoints and host keys, and refuses a mislabelled key', () => {
    expect(parseEndpoint('1.2.3.4:22')).toEqual({ host: '1.2.3.4', port: 22 })
    expect(parseEndpoint('[2001:db8::1]:2200')).toEqual({ host: '2001:db8::1', port: 2200 })
    expect(parseEndpoint('1.2.3.4')).toBeNull()
    expect(parseHostKey(HOST_KEY)?.keyType).toBe('ssh-ed25519')
    expect(parseHostKey(HOST_KEY.replace('ssh-ed25519', 'ssh-rsa'))).toBeNull()
  })

  it('keeps folder names and remotes safe to use on the machine', () => {
    expect(folderName('C:\\code\\my app')).toBe('my-app')
    expect(folderName('/x/--rf')).toBe('rf')
    expect(folderName('/x/日本')).toBe('project')
    expect(portableOriginUrl('git@github.com:acme/app.git')).toBe('https://github.com/acme/app.git')
    expect(portableOriginUrl('https://token@gitlab.com/a/b')).toBe('https://gitlab.com/a/b')
    expect(portableOriginUrl('/srv/git/app')).toBeNull()
  })
})
