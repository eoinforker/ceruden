import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildUnixCliLauncher, ensureDevLauncher } from './cli-dev-launcher'

describe.skipIf(process.platform === 'win32')('cli-dev-launcher POSIX shims', () => {
  let root = ''
  let cliEntry = ''

  beforeAll(() => {
    root = mkdtempSync(path.join(tmpdir(), 'ceruden-cli-dev-launcher-'))
    const cliDir = path.join(root, 'out', 'cli')
    mkdirSync(cliDir, { recursive: true })
    cliEntry = path.join(cliDir, 'index.js')
    writeFileSync(
      cliEntry,
      'process.stdout.write(JSON.stringify({ argv: process.argv.slice(2), userData: process.env.CERUDEN_USER_DATA_PATH, cliCommand: process.env.CERUDEN_CLI_COMMAND, devInvocation: process.env.CERUDEN_DEV_CLI_INVOCATION }))'
    )
  })

  afterAll(() => {
    if (root) {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('pins distinct absolute CERUDEN_CLI_COMMAND paths and CERUDEN_DEV_CLI_INVOCATION=1 in ceruden-dev and ceruden, keeping $ literal', async () => {
    const marker = path.join(root, 'dev-launcher-injected')
    const userDataPath = path.join(root, `profile $EXPANDED $(touch ${marker}) it's`)

    const devShimPath = await ensureDevLauncher({
      platform: process.platform,
      userDataPath,
      execPath: process.execPath,
      cliEntryPath: cliEntry,
      commandName: 'ceruden-dev'
    })
    const expectedDevShim = path.join(userDataPath, 'cli', 'bin', 'ceruden-dev')
    const expectedAliasShim = path.join(userDataPath, 'cli', 'bin', 'ceruden')
    expect(devShimPath).toBe(expectedDevShim)

    const devBytes = readFileSync(expectedDevShim, 'utf8')
    const aliasBytes = readFileSync(expectedAliasShim, 'utf8')
    expect(devBytes).not.toBe(aliasBytes)
    expect(devBytes).not.toContain('$0')
    expect(aliasBytes).not.toContain('$0')

    for (const shimPath of [expectedDevShim, expectedAliasShim]) {
      const result = spawnSync('bash', [shimPath, 'status'], {
        env: {
          PATH: `${path.dirname(process.execPath)}${path.delimiter}/usr/bin${path.delimiter}/bin`,
          EXPANDED: 'SHOULD_NOT_EXPAND',
          CERUDEN_CLI_COMMAND: '/Applications/Ceruden.app/Contents/Resources/bin/ceruden'
        },
        encoding: 'utf8'
      })
      expect(result.status).toBe(0)
      expect(existsSync(marker)).toBe(false)
      expect(JSON.parse(result.stdout)).toEqual({
        argv: ['status'],
        userData: userDataPath,
        cliCommand: shimPath,
        devInvocation: '1'
      })
    }
  })

  it('leaves cerudend branches (node, bun-compiled, bun-aot) of buildUnixCliLauncher untouched', () => {
    const launcherPath = '/tmp/ceruden-profile/cli/bin/ceruden'
    for (const runtime of ['node', 'bun-compiled', 'bun-aot'] as const) {
      const script = buildUnixCliLauncher(
        '/usr/local/bin/node',
        '/opt/ceruden/cli/index.js',
        '/tmp/ceruden-profile',
        runtime,
        launcherPath
      )
      expect(script).not.toContain('CERUDEN_CLI_COMMAND')
      expect(script).not.toContain('CERUDEN_DEV_CLI_INVOCATION')
    }
  })
})
