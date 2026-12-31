import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  installServeService,
  readServeServiceStatus,
  uninstallServeService,
  type ServeServiceDeps
} from './serve-service'
import { renderServeService } from '../runtime/serve/supervision/serve-service-unit'

describe.skipIf(process.platform !== 'linux')('serve systemd unit paths', () => {
  const homeDir = '/home/ceruden-test'
  const fallbackDir = '/home/ceruden-test/.config/systemd/user'
  const deps: ServeServiceDeps = {
    platform: 'linux',
    env: {
      CERUDEN_USER_DATA_PATH: '/tmp/ceruden-test-profile',
      XDG_CONFIG_HOME: '/tmp/ceruden-shell-config',
      XDG_RUNTIME_DIR: '/tmp/ceruden-runtime'
    },
    homeDir,
    uid: 1000,
    run: async () => ({ code: 1, out: 'No session bus' })
  }
  const preview = (overrides: Partial<ServeServiceDeps> = {}) =>
    installServeService({ command: '/usr/bin/true', dryRun: true }, { ...deps, ...overrides })

  it('prefers persistent manager paths and rejects runtime-only paths', async () => {
    const directories = [
      ['/srv/ceruden config/systemd/user', '/srv/ceruden config/systemd/user'],
      ['/home/ceruden-test/.config/systemd/user', fallbackDir],
      ['/run/user/1000/systemd/user', fallbackDir],
      ['/tmp/ceruden-runtime/systemd/user', fallbackDir],
      ['/srv/config/systemd/user', '/srv/config/systemd/user', '/opt/extra/systemd/user.control']
    ]
    for (const [directory, expected, ...earlierPaths] of directories) {
      const result = await preview({
        run: async () => ({
          code: 0,
          out: JSON.stringify({
            type: 'as',
            data: [...earlierPaths, `${directory}.control`, directory]
          })
        })
      })

      expect(dirname(String(result.unitPath))).toBe(expected)
    }
  })

  it('keeps the default directory when the manager is unavailable', async () => {
    const result = await preview()
    expect(dirname(String(result.unitPath))).toBe(fallbackDir)
  })

  it('keeps the default directory when busctl succeeds with non-JSON output', async () => {
    const result = await preview({ run: async () => ({ code: 0, out: 'busctl debug output' }) })
    expect(dirname(String(result.unitPath))).toBe(fallbackDir)
  })

  it('uses the manager directory for install, status and uninstall alike', async () => {
    const root = mkdtempSync(join('/var/tmp', 'ceruden-unit-dir-'))
    try {
      const managerDir = join(root, 'manager config', 'systemd', 'user')
      mkdirSync(managerDir, { recursive: true })
      const calls: string[] = []
      const run: ServeServiceDeps['run'] = async (cmd, args) => {
        calls.push(`${cmd} ${args.join(' ')}`)
        return cmd === 'busctl'
          ? {
              code: 0,
              out: JSON.stringify({ type: 'as', data: [`${managerDir}.control`, managerDir] })
            }
          : { code: 0, out: '' }
      }
      const options = { homeDir: join(root, 'home'), run }
      const dry = await preview(options)
      const unitPath = String(dry.unitPath)
      expect(dirname(unitPath)).toBe(managerDir)

      writeFileSync(unitPath, '[Unit]\n')
      const status = await readServeServiceStatus({ ...deps, ...options })
      expect(status.unitPath).toBe(unitPath)
      expect(status.installed).toBe(true)

      const removed = await uninstallServeService({ ...deps, ...options })
      expect(removed).toMatchObject({ removed: true, unitPath })
      expect(existsSync(unitPath)).toBe(false)
      expect(calls.filter((c) => c.startsWith('busctl'))).toHaveLength(3)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('serve Windows Task Scheduler service', () => {
  it('renders logon trigger and restart-on-failure task XML', () => {
    const winSpec = renderServeService({
      platform: 'win32',
      homeDir: 'C:\\Users\\eoin',
      systemdUnitDir: '',
      command: 'C:\\Program Files\\Ceruden\\ceru.exe',
      userDataPath: 'C:\\Users\\eoin\\AppData\\Roaming\\Ceruden',
      defaultUserDataPath: 'C:\\Users\\eoin\\AppData\\Roaming\\Ceruden',
      path: 'C:\\Windows\\System32'
    })
    expect(winSpec.manager).toBe('task-scheduler')
    expect(winSpec.name).toBe('CerudenServe')
    expect(winSpec.content).toContain('<LogonTrigger>')
    expect(winSpec.content).toContain('<RestartOnFailure>')
    expect(winSpec.content).toContain('serve --no-pairing')
  })
})
