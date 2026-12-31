import type { IpcMainInvokeEvent } from 'electron'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  CerudenDesignAuditSummary,
  CerudenShoulderAuditItem,
  CerudenShoulderCreateResult,
  CerudenShoulderRevokeResult,
  CerudenShoulderSessionSummary,
  CerudenTailscaleStatus,
  CerudenTailscaleStopResult
} from '../../../preload/api/ceruden-tools/ceruden-tools-api'
import type { IpcHandleListener, IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type {
  ManageTailscaleServeOptions,
  TailscaleServeHandle
} from '../../tailscale-serve/tailscale-serve'
import { CERUDEN_TOOLS_IPC_CHANNELS, registerCerudenToolsHandlers } from './ceruden-tools-handlers'
import { createShoulderShareController } from './shoulder-share-controller'
import { createTailscaleServeController } from './tailscale-serve-controller'

vi.mock('electron', () => ({
  app: {
    once: vi.fn(),
    removeListener: vi.fn()
  }
}))

type TestHarness = {
  invoke: <T>(channel: string, ...args: unknown[]) => Promise<T>
  triggerBeforeQuit: () => void
  dispose: () => Promise<void>
  channels: string[]
}

function createFakeIpc(): {
  registrar: IpcHandleRegistrar
  handlers: Map<string, IpcHandleListener>
} {
  const handlers = new Map<string, IpcHandleListener>()
  return {
    handlers,
    registrar: {
      handle: (channel, listener) => {
        handlers.set(channel, listener)
      }
    }
  }
}

const dummyEvent = {} as unknown as IpcMainInvokeEvent

const disposers: (() => Promise<void>)[] = []
const tempDirs: string[] = []

afterEach(async () => {
  while (disposers.length > 0) {
    await disposers
      .pop()?.()
      .catch(() => undefined)
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
})

function setupHarness(
  overrides: Parameters<typeof registerCerudenToolsHandlers>[1] = {}
): TestHarness {
  const { registrar, handlers } = createFakeIpc()
  const quitListeners = new Set<() => void>()
  const handle = registerCerudenToolsHandlers(registrar, {
    ...overrides,
    subscribeBeforeQuit: (listener) => {
      quitListeners.add(listener)
      return () => quitListeners.delete(listener)
    }
  })
  disposers.push(handle.dispose)
  return {
    channels: [...handlers.keys()],
    invoke: async <T>(channel: string, ...args: unknown[]): Promise<T> => {
      const fn = handlers.get(channel)
      if (!fn) {
        throw new Error(`Missing handler for ${channel}`)
      }
      return (await fn(dummyEvent, ...args)) as T
    },
    triggerBeforeQuit: () => {
      for (const listener of Array.from(quitListeners)) {
        listener()
      }
    },
    dispose: handle.dispose
  }
}

describe('ceruden-tools-handlers IPC', () => {
  it('registers all Ceruden & Ceruden IPC channels', () => {
    const harness = setupHarness()
    expect(harness.channels).toEqual([...CERUDEN_TOOLS_IPC_CHANNELS])
  })

  describe('Tailscale Serve lifecycle', () => {
    it('reports not-installed when the tailscale binary is missing', async () => {
      const tailscale = createTailscaleServeController({
        findBinary: async () => null,
        getDefaultPort: () => 6769
      })
      const harness = setupHarness({ tailscale })

      const status = await harness.invoke<CerudenTailscaleStatus>(
        'ceruden-tools:tailscale:getStatus'
      )
      expect(status.state).toBe('not-installed')
      expect(status.binaryFound).toBe(false)
      expect(status.serving).toBe(false)
      expect(status.defaultPort).toBe(6769)
    })

    it('manages start, idempotent restart, stop, and before-quit cleanup', async () => {
      const stopSpies: ReturnType<typeof vi.fn<() => Promise<{ ok: true; value: boolean }>>>[] = []
      const manageServe = vi.fn(async (options: ManageTailscaleServeOptions) => {
        const stopSpy = vi.fn(async () => ({ ok: true as const, value: true }))
        stopSpies.push(stopSpy)
        const serveHandle: TailscaleServeHandle = {
          servePort: options.servePort ?? 443,
          localHost: options.localHost ?? '127.0.0.1',
          localPort: options.localPort,
          httpsUrl: `https://macbook.tailnet.ts.net/`,
          alreadyPublished: false,
          stop: stopSpy
        }
        return { ok: true as const, value: serveHandle }
      })
      const tailscale = createTailscaleServeController({
        findBinary: async () => '/usr/bin/tailscale',
        getDaemonStatus: async () => ({
          ok: true,
          value: {
            running: true,
            backendState: 'Running',
            magicDnsName: 'macbook.tailnet.ts.net',
            tailnetIpv4Addresses: ['100.64.0.12'],
            httpsServeEnabled: true
          }
        }),
        manageServe,
        getDefaultPort: () => 6768
      })
      const harness = setupHarness({ tailscale })

      const initial = await harness.invoke<CerudenTailscaleStatus>(
        'ceruden-tools:tailscale:getStatus'
      )
      expect(initial.state).toBe('stopped')
      expect(initial.daemonRunning).toBe(true)
      expect(initial.httpsUrl).toBeNull()

      const started = await harness.invoke<CerudenTailscaleStatus>(
        'ceruden-tools:tailscale:start',
        {
          port: 6768,
          targetHost: '127.0.0.1'
        }
      )
      expect(started.state).toBe('connected')
      expect(started.serving).toBe(true)
      expect(started.httpsUrl).toBe('https://macbook.tailnet.ts.net/')
      expect(manageServe).toHaveBeenCalledTimes(1)

      // Calling start again with identical target reuses active handle.
      const repeated = await harness.invoke<CerudenTailscaleStatus>(
        'ceruden-tools:tailscale:start',
        {
          port: 6768,
          targetHost: '127.0.0.1'
        }
      )
      expect(repeated.serving).toBe(true)
      expect(manageServe).toHaveBeenCalledTimes(1)

      // Switching port cleanly stops previous handle first.
      await harness.invoke<CerudenTailscaleStatus>('ceruden-tools:tailscale:start', {
        port: 7001,
        targetHost: '127.0.0.1'
      })
      expect(stopSpies[0]).toHaveBeenCalledTimes(1)
      expect(manageServe).toHaveBeenCalledTimes(2)

      const stopped = await harness.invoke<CerudenTailscaleStopResult>(
        'ceruden-tools:tailscale:stop'
      )
      expect(stopped.stopped).toBe(true)
      expect(stopped.status.state).toBe('stopped')
      expect(stopped.status.httpsUrl).toBeNull()
      expect(stopSpies[1]).toHaveBeenCalledTimes(1)

      // Start again and verify before-quit cleans up the live Tailscale Serve handle.
      await harness.invoke<CerudenTailscaleStatus>('ceruden-tools:tailscale:start', { port: 6768 })
      harness.triggerBeforeQuit()
      await vi.waitFor(() => {
        expect(stopSpies[2]).toHaveBeenCalledTimes(1)
      })
    })

    it('rejects non-loopback targetHost and out-of-range ports', async () => {
      const tailscale = createTailscaleServeController({
        findBinary: async () => '/usr/bin/tailscale'
      })
      const harness = setupHarness({ tailscale })

      await expect(
        harness.invoke('ceruden-tools:tailscale:start', { port: 6768, targetHost: '0.0.0.0' })
      ).rejects.toThrow(/loopback/i)
      await expect(
        harness.invoke('ceruden-tools:tailscale:start', { port: 70000, targetHost: '127.0.0.1' })
      ).rejects.toThrow(/port/i)
    })
  })

  describe('Over-the-Shoulder Share lifecycle', () => {
    it('starts loopback server lazily, enforces read-only vs guided scopes, audits, and stops when last session revokes', async () => {
      const shoulder = createShoulderShareController()
      const harness = setupHarness({ shoulder })

      expect(shoulder.isServerRunning()).toBe(false)
      expect(
        await harness.invoke<CerudenShoulderSessionSummary[]>('ceruden-tools:shoulder:listSessions')
      ).toEqual([])
      expect(shoulder.isServerRunning()).toBe(false)

      // Create read-only session -> lazily starts loopback server.
      const readCreated = await harness.invoke<CerudenShoulderCreateResult>(
        'ceruden-tools:shoulder:createSession',
        { scope: 'read-only', ttlMinutes: 15, label: 'Design check' }
      )
      expect(shoulder.isServerRunning()).toBe(true)
      expect(readCreated.baseUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      expect(readCreated.session.scope).toBe('read-only')
      expect(readCreated.session.label).toBe('Design check')

      const readStatusRes = await fetch(`${readCreated.session.url}status`)
      expect(readStatusRes.status).toBe(200)
      const readStatusJson = (await readStatusRes.json()) as { role: string }
      expect(readStatusJson.role).toBe('read')

      // Read-only link must reject write mutations with 403 and record audit entry.
      const deniedRes = await fetch(`${readCreated.session.url}action`, {
        method: 'POST',
        headers: {
          Origin: readCreated.baseUrl,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type: 'click' })
      })
      expect(deniedRes.status).toBe(403)

      // Create guided session on same server and verify guided write succeeds.
      const guidedCreated = await harness.invoke<CerudenShoulderCreateResult>(
        'ceruden-tools:shoulder:createSession',
        { scope: 'guided', ttlMinutes: 60, label: 'Guided pairing' }
      )
      expect(guidedCreated.baseUrl).toBe(readCreated.baseUrl)
      const guidedActionRes = await fetch(`${guidedCreated.session.url}action`, {
        method: 'POST',
        headers: {
          Origin: guidedCreated.baseUrl,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ type: 'focus' })
      })
      expect(guidedActionRes.status).toBe(200)

      const listed = await harness.invoke<CerudenShoulderSessionSummary[]>(
        'ceruden-tools:shoulder:listSessions'
      )
      expect(listed).toHaveLength(2)

      // Revoking first session keeps server running for second session.
      const firstRevoke = await harness.invoke<CerudenShoulderRevokeResult>(
        'ceruden-tools:shoulder:revokeSession',
        readCreated.session.id
      )
      expect(firstRevoke).toEqual({ revoked: true, serverStopped: false })
      expect(shoulder.isServerRunning()).toBe(true)

      // Revoking last session stops the loopback server cleanly.
      const lastRevoke = await harness.invoke<CerudenShoulderRevokeResult>(
        'ceruden-tools:shoulder:revokeSession',
        guidedCreated.session.id
      )
      expect(lastRevoke).toEqual({ revoked: true, serverStopped: true })
      expect(shoulder.isServerRunning()).toBe(false)

      // Audit log retains creation, denied write, and revocation without exposing raw bearer tokens.
      const audit = await harness.invoke<CerudenShoulderAuditItem[]>(
        'ceruden-tools:shoulder:getAuditLog'
      )
      const actions = audit.map((entry) => entry.action)
      expect(actions).toContain('session.created')
      expect(actions).toContain('action.denied')
      expect(actions).toContain('session.revoked')
      const readTokenSegment = new URL(readCreated.session.url).pathname.replace(/^\/|\/$/g, '')
      expect(JSON.stringify(audit)).not.toContain(readTokenSegment)
    })

    it('rejects invalid share params and disposes active server on before-quit', async () => {
      const shoulder = createShoulderShareController()
      const harness = setupHarness({ shoulder })

      await expect(
        harness.invoke('ceruden-tools:shoulder:createSession', { scope: 'admin', ttlMinutes: 15 })
      ).rejects.toThrow(/scope/i)
      await expect(
        harness.invoke('ceruden-tools:shoulder:createSession', {
          scope: 'read-only',
          ttlMinutes: 0
        })
      ).rejects.toThrow(/ttl/i)
      await expect(harness.invoke('ceruden-tools:shoulder:revokeSession', '   ')).rejects.toThrow(
        /id/i
      )

      await harness.invoke('ceruden-tools:shoulder:createSession', {
        scope: 'read-only',
        ttlMinutes: 15
      })
      expect(shoulder.isServerRunning()).toBe(true)

      harness.triggerBeforeQuit()
      await vi.waitFor(() => {
        expect(shoulder.isServerRunning()).toBe(false)
      })
    })
  })

  describe('Design Engine DTCG/WCAG audit', () => {
    it('extracts DTCG tokens and computes WCAG AA/AAA contrast summary for an authorized workspace', async () => {
      const workspaceDir = await mkdtemp(join(tmpdir(), 'ceruden-design-audit-'))
      tempDirs.push(workspaceDir)
      await mkdir(join(workspaceDir, 'src'), { recursive: true })
      await writeFile(
        join(workspaceDir, 'src', 'tokens.css'),
        [
          ':root {',
          '  --color-background: #ffffff;',
          '  --color-foreground: #111827;',
          '  --color-text-muted: #d1d5db;',
          '  --spacing-md: 16px;',
          '  --radius-md: 8px;',
          '}'
        ].join('\n'),
        'utf8'
      )

      const harness = setupHarness({
        authorizeWorkspacePath: async (p) => {
          const resolved = resolve(p)
          if (resolved !== resolve(workspaceDir)) {
            throw new Error('Access denied: path outside allowed workspaces.')
          }
          return resolved
        }
      })

      const summary = await harness.invoke<CerudenDesignAuditSummary>(
        'ceruden-tools:design:runAudit',
        {
          workspacePath: workspaceDir
        }
      )
      expect(summary.tokenCount).toBeGreaterThanOrEqual(5)
      expect(summary.scannedFiles).toBeGreaterThanOrEqual(1)
      expect(summary.groups.color).toBeGreaterThanOrEqual(3)
      expect(summary.contrastSummary.total).toBeGreaterThanOrEqual(2)
      expect(summary.contrastSummary.aaPass).toBeGreaterThanOrEqual(1)
      expect(summary.contrastSummary.aaaPass).toBeGreaterThanOrEqual(1)
      expect(summary.contrastSummary.aaFail).toBeGreaterThanOrEqual(1)
      expect(summary.issues.some((issue) => issue.code === 'contrast_fail')).toBe(true)
    })

    it('rejects invalid, non-directory, missing, unauthorized, and symlink-escaping workspace paths', async () => {
      const allowedRoot = await mkdtemp(join(tmpdir(), 'ceruden-audit-allowed-'))
      const outsideDir = await mkdtemp(join(tmpdir(), 'ceruden-audit-outside-'))
      tempDirs.push(allowedRoot, outsideDir)

      const regularFile = join(allowedRoot, 'file.css')
      await writeFile(regularFile, ':root { --color-bg: #ffffff; }', 'utf8')
      const escapeLink = join(allowedRoot, 'escape-link')
      await symlink(outsideDir, escapeLink)

      const harness = setupHarness({
        authorizeWorkspacePath: async (p) => {
          const resolved = resolve(p)
          if (resolved === resolve(escapeLink)) {
            throw new Error('Access denied: symlink escapes allowed workspace roots.')
          }
          if (!resolved.startsWith(resolve(allowedRoot))) {
            throw new Error('Access denied: path outside allowed workspaces.')
          }
          return resolved
        }
      })

      await expect(
        harness.invoke('ceruden-tools:design:runAudit', { workspacePath: '' })
      ).rejects.toThrow(/non-empty absolute/i)
      await expect(
        harness.invoke('ceruden-tools:design:runAudit', { workspacePath: 'relative/path' })
      ).rejects.toThrow(/non-empty absolute/i)
      await expect(
        harness.invoke('ceruden-tools:design:runAudit', { workspacePath: outsideDir })
      ).rejects.toThrow(/Access denied/i)
      await expect(
        harness.invoke('ceruden-tools:design:runAudit', { workspacePath: escapeLink })
      ).rejects.toThrow(/Access denied/i)
      await expect(
        harness.invoke('ceruden-tools:design:runAudit', { workspacePath: regularFile })
      ).rejects.toThrow(/existing directory/i)
      await expect(
        harness.invoke('ceruden-tools:design:runAudit', {
          workspacePath: join(allowedRoot, 'missing')
        })
      ).rejects.toThrow(/does not exist/i)
    })
  })
})
