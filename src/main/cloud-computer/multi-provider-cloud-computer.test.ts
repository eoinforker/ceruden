import { describe, expect, it } from 'vitest'
import {
  CLOUD_COMPUTER_RECIPE_ID,
  parseCloudComputerPreferences
} from '../../shared/cloud-computer/cloud-computer'
import type { EphemeralVmRuntimeRecord } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { joinCloudComputers } from './cloud-computer-inventory'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import { cloudflareSandboxAccount } from './cloudflare-sandbox-account'
import {
  CloudflareSandboxApiClient,
  parseCloudflareSandboxCredential
} from './cloudflare-sandbox-api-client'
import { exeAccount } from './exe-account'
import { ExeApiClient, parseExeNdjson, sanitizeExeVmName } from './exe-api-client'
import { instaboxAccount } from './instabox-account'
import { InstaboxApiClient, parseInstaboxSshAccess } from './instabox-api-client'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  })
}

describe('Multi-provider Cloud Computers (InstaBox, exe.dev, Cloudflare, Boat)', () => {
  it('parses provider preferences safely with backward-compatible Boat default', () => {
    expect(parseCloudComputerPreferences(null).provider).toBe('boat')
    expect(parseCloudComputerPreferences({ provider: 'instabox', size: 'default' }).provider).toBe(
      'instabox'
    )
    expect(parseCloudComputerPreferences({ provider: 'exe' }).provider).toBe('exe')
    expect(parseCloudComputerPreferences({ provider: 'cloudflare' }).provider).toBe('cloudflare')
    expect(parseCloudComputerPreferences({ provider: 'unknown' }).provider).toBe('boat')
  })

  it('parses InstaBox SSH tokens and drives create/operation/exec/ssh/list/suspend/remove', async () => {
    expect(parseInstaboxSshAccess({ uri: 'ssh://ibssh_abc123@ssh.instabox.sh:2222' })).toEqual({
      username: 'ibssh_abc123',
      host: 'ssh.instabox.sh',
      port: 2222
    })
    expect(parseInstaboxSshAccess({ command: 'ssh -p 2222 ibssh_xyz@ssh.instabox.sh' })).toEqual({
      username: 'ibssh_xyz',
      host: 'ssh.instabox.sh',
      port: 2222
    })

    const calls: string[] = []
    const client = new InstaboxApiClient('ibk_test_key', {
      pollMs: 1,
      fetch: async (url, init) => {
        const u = new URL(String(url))
        calls.push(`${init?.method ?? 'GET'} ${u.pathname}`)
        if (u.pathname === '/v1/me') {
          return jsonResponse({ org: { id: 'org_1' } })
        }
        if (u.pathname === '/v1/machines' && init?.method === 'POST') {
          expect(JSON.parse(String(init.body))).toEqual({
            name: 'my-repo',
            templateId: 'agent-browser',
            metadata: { [INSTANCE_LABEL]: 'inst-1' }
          })
          return jsonResponse({ id: 'op_1', machineId: 'm_1', state: 'running' }, 202)
        }
        if (u.pathname === '/v1/operations/op_1') {
          return jsonResponse({
            id: 'op_1',
            machineId: 'm_1',
            state: 'succeeded',
            machine: {
              id: 'm_1',
              name: 'my-repo',
              state: 'running',
              metadata: { [INSTANCE_LABEL]: 'inst-1', [INSTALL_LABEL]: 'install-a' },
              spec: { vcpus: 4, memMiB: 8192 }
            }
          })
        }
        if (u.pathname === '/v1/machines' && (!init?.method || init.method === 'GET')) {
          return jsonResponse({
            machines: [
              {
                id: 'm_1',
                name: 'my-repo',
                state: 'running',
                metadata: { [INSTANCE_LABEL]: 'inst-1', [INSTALL_LABEL]: 'install-a' },
                spec: { vcpus: 4, memMiB: 8192 }
              }
            ]
          })
        }
        if (u.pathname === '/v1/machines/m_1/ssh-tokens') {
          return jsonResponse({ command: 'ssh ibssh_tok@ssh.instabox.sh' })
        }
        if (u.pathname === '/v1/machines/m_1/exec') {
          return jsonResponse({ stdout: 'ok\n', stderr: '', exitCode: 0, timedOut: false })
        }
        if (u.pathname === '/v1/machines/m_1/suspend') {
          return new Response(null, { status: 204 })
        }
        if (u.pathname === '/v1/machines/m_1' && init?.method === 'DELETE') {
          // Without the machine named here InstaBox refuses, and it would stay on the account.
          expect(new Headers(init.headers).get('x-confirm-delete')).toBe('m_1')
          expect(new Headers(init.headers).get('idempotency-key')).toBeTruthy()
          return new Response(null, { status: 204 })
        }
        return jsonResponse({ error: { message: 'unexpected' } }, 404)
      }
    })

    expect(await client.accountId()).toBe('org_1')
    const created = await client.create({
      name: 'my-repo',
      labels: { [INSTANCE_LABEL]: 'inst-1' },
      idempotencyKey: 'idem-1'
    })
    expect(created.id).toBe('m_1')
    expect(await client.createSshToken('m_1')).toEqual({
      username: 'ibssh_tok',
      host: 'ssh.instabox.sh',
      port: 2222
    })
    expect((await client.run('m_1', { command: 'echo ok' })).stdout).toBe('ok\n')

    const account = instaboxAccount(client)
    const listed = await account.list()
    expect(listed).toHaveLength(1)
    expect(listed[0]?.provider).toBe('instabox')
    expect(listed[0]?.size).toBe('default')
    await account.sleep('m_1')
    await account.remove('m_1')
    expect(calls).toContain('POST /v1/machines/m_1/suspend')
    expect(calls).toContain('DELETE /v1/machines/m_1')
  })

  it('drives exe.dev POST /exec JSON and NDJSON streams cleanly', async () => {
    const ndjson = [
      '',
      JSON.stringify({ stdout: Buffer.from('hello ').toString('base64') }),
      '',
      JSON.stringify({ stdout: Buffer.from('world\n').toString('base64') }),
      JSON.stringify({ stderr: Buffer.from('warn\n').toString('base64') }),
      JSON.stringify({ exit_code: 0 })
    ].join('\n')
    expect(parseExeNdjson(ndjson)).toEqual({
      stdout: 'hello world\n',
      stderr: 'warn\n',
      exitCode: 0,
      timedOut: false
    })
    expect(sanitizeExeVmName('My App / Feature', '12345678-abcd')).toBe(
      'ceru-my-app-feature-12345678'
    )

    const commands: string[] = []
    const client = new ExeApiClient('exe1.token', {
      fetch: async (_url, init) => {
        const body = String(init?.body ?? '')
        commands.push(body)
        if (body === 'whoami') {
          return jsonResponse({ user_id: 'u_exe_1' })
        }
        if (body.startsWith('new --sandbox')) {
          return jsonResponse({
            vm_name: 'ceru-app-12345678',
            status: 'running',
            ssh_dest: 'ceru-app-12345678.exe.xyz',
            tags: [`${INSTANCE_LABEL}:inst-2`, `${INSTALL_LABEL}:install-a`],
            vcpus: 4
          })
        }
        if (body === 'ls') {
          return jsonResponse({
            vms: [
              {
                vm_name: 'ceru-app-12345678',
                status: 'running',
                tags: [`${INSTANCE_LABEL}:inst-2`, `${INSTALL_LABEL}:install-a`],
                vcpus: 4
              }
            ]
          })
        }
        if (body.startsWith('ssh ')) {
          return new Response(
            `${JSON.stringify({ stdout: Buffer.from('done').toString('base64') })}\n${JSON.stringify({ exit_code: 0 })}\n`,
            { status: 200 }
          )
        }
        return jsonResponse({ ok: true })
      }
    })

    expect(await client.accountId()).toBe('u_exe_1')
    const vm = await client.create({
      name: 'ceru-app-12345678',
      vcpus: 4,
      memoryGB: 8,
      tags: [`${INSTANCE_LABEL}:inst-2`]
    })
    expect(vm.sshDest).toBe('ceru-app-12345678.exe.xyz')
    expect((await client.run(vm.name, { command: 'true' })).stdout).toBe('done')

    const account = exeAccount(client)
    const listed = await account.list()
    expect(listed[0]).toMatchObject({
      provider: 'exe',
      id: 'ceru-app-12345678',
      state: 'on',
      size: 'default'
    })
    await account.sleep(vm.name)
    await account.remove(vm.name)
    expect(commands).toContain("pause 'ceru-app-12345678'")
    expect(commands).toContain("rm 'ceru-app-12345678'")
  })

  it('parses Cloudflare Sandbox credentials and drives Worker lifecycle + mixed inventory join', async () => {
    expect(parseCloudflareSandboxCredential('https://sbx.example.workers.dev|secret-123')).toEqual({
      baseUrl: 'https://sbx.example.workers.dev',
      token: 'secret-123'
    })
    expect(
      parseCloudflareSandboxCredential(
        JSON.stringify({ url: 'https://sbx.example.workers.dev/', token: 'tok' })
      )
    ).toEqual({
      baseUrl: 'https://sbx.example.workers.dev',
      token: 'tok'
    })

    const client = new CloudflareSandboxApiClient(
      { baseUrl: 'https://sbx.example.workers.dev', token: 'secret-123' },
      {
        fetch: async (url, init) => {
          const u = new URL(String(url))
          if (u.pathname === '/v1/health') {
            return jsonResponse({ ok: true, accountId: 'cf-acct-1' })
          }
          if (u.pathname === '/v1/sandboxes' && init?.method === 'POST') {
            return jsonResponse({
              id: 'cf-1',
              name: 'edge-box',
              state: 'on',
              size: 'default',
              labels: { [INSTANCE_LABEL]: 'inst-3', [INSTALL_LABEL]: 'install-a' }
            })
          }
          if (u.pathname === '/v1/sandboxes') {
            return jsonResponse({
              sandboxes: [
                {
                  id: 'cf-1',
                  name: 'edge-box',
                  state: 'on',
                  size: 'default',
                  monthDollars: 4.5,
                  previewUrl: 'https://cf-1.preview.ceruden.com',
                  labels: { [INSTANCE_LABEL]: 'inst-3', [INSTALL_LABEL]: 'install-a' }
                }
              ]
            })
          }
          if (u.pathname === '/v1/sandboxes/cf-1/connect') {
            return jsonResponse({
              pairingCode: 'ceruden://pair#abc',
              projectRoot: '/workspace/app'
            })
          }
          return new Response(null, { status: 204 })
        }
      }
    )

    expect(await client.accountId()).toBe('cf-acct-1')
    const conn = await client.connect('cf-1', '/workspace/app')
    expect(conn.pairingCode).toBe('ceruden://pair#abc')

    const cfItems = await cloudflareSandboxAccount(client).list()
    const runtimes: EphemeralVmRuntimeRecord[] = [
      {
        id: 'inst-3',
        repoId: 'repo-1',
        repoPath: '/repo',
        recipeId: CLOUD_COMPUTER_RECIPE_ID,
        workspaceId: 'ws-3',
        workspaceName: 'Edge Workspace',
        status: 'running',
        cleanupStatus: 'not_started',
        createdAt: 1_700_000_000_000,
        updatedAt: 1_700_000_000_000,
        recipeResult: {
          schemaVersion: 1,
          connection: {
            type: 'ceruden-server',
            pairingCode: 'ceruden://pair#abc',
            projectRoot: '/workspace/app'
          },
          userData: { provider: 'cloudflare', sandboxId: 'cf-1' }
        }
      }
    ]
    const joined = joinCloudComputers(cfItems, runtimes, 'install-a')
    expect(joined).toHaveLength(1)
    expect(joined[0]).toMatchObject({
      provider: 'cloudflare',
      machineId: 'cf-1',
      runtimeId: 'inst-3',
      workspaceId: 'ws-3',
      state: 'on',
      monthDollars: 4.5,
      previewUrl: 'https://cf-1.preview.ceruden.com'
    })
  })

  it('converts malformed Cloudflare/InstaBox JSON into BoatApiError, retries InstaBox wake conflict, creates 0-byte exe uploads, and stops cursor loops', async () => {
    const badCf = new CloudflareSandboxApiClient(
      { baseUrl: 'https://worker.example.com', token: 'tok' },
      { fetch: async () => jsonResponse({ sandboxes: 'not-an-array' }) }
    )
    await expect(badCf.list()).rejects.toMatchObject({
      name: 'BoatApiError',
      code: 'invalid_response'
    })

    const badInstabox = new InstaboxApiClient('ibk_test', {
      fetch: async () => jsonResponse({ machines: 'not-an-array' })
    })
    await expect(badInstabox.list()).rejects.toMatchObject({
      name: 'BoatApiError',
      code: 'invalid_response'
    })

    let wakeCalls = 0
    const wakingInstabox = new InstaboxApiClient('ibk_test', {
      pollMs: 1,
      fetch: async (url, init) => {
        const u = new URL(String(url))
        if (u.pathname === '/v1/machines/m_1/resume' && init?.method === 'POST') {
          wakeCalls += 1
          return jsonResponse({ error: { code: 'operation_conflict', message: 'busy' } }, 409)
        }
        if (u.pathname === '/v1/machines/m_1' && (!init?.method || init.method === 'GET')) {
          return jsonResponse({ id: 'm_1', name: 'box', state: 'running', metadata: {} })
        }
        return new Response(null, { status: 204 })
      }
    })
    await wakingInstabox.wake('m_1', 'paused')
    expect(wakeCalls).toBe(1)

    const exeCommands: string[] = []
    const exe = new ExeApiClient('exe1.token', {
      fetch: async (_url, init) => {
        exeCommands.push(String(init?.body ?? ''))
        return new Response(`${JSON.stringify({ exit_code: 0 })}\n`, { status: 200 })
      }
    })
    await exe.upload('vm-1', '/tmp/empty.txt', new Uint8Array())
    expect(exeCommands).toEqual(["ssh 'vm-1' ': > '\\''/tmp/empty.txt'\\'''"])

    let pages = 0
    const loopingInstabox = new InstaboxApiClient('ibk_test', {
      fetch: async () => {
        pages += 1
        return jsonResponse({
          machines: [{ id: `m_${pages}`, name: 'box', state: 'running', metadata: {} }],
          nextCursor: 'same-cursor'
        })
      }
    })
    const listed = await loopingInstabox.list()
    expect(pages).toBe(2)
    expect(listed.map((m) => m.id)).toEqual(['m_1', 'm_2'])
  })
})
