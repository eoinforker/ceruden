// Runs the headless-server suites under the pinned Node (design D4/D4a), not the host's.
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { globSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import {
  CERUDEND_CLI_ENTRY_FILENAME,
  CERUDEND_SERVER_ENTRY_FILENAME,
  CERUDEND_VERSION_FILENAME
} from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-artifacts.ts'
import { NODE_RUNTIME_PIN } from '../../../../src/shared/node-runtime/node-runtime-pin.ts'
import {
  CERUDEND_PROFILE_PREFLIGHT_FLAG,
  parseCerudendProfilePreflight
} from '../../../../src/shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight.ts'
import { packagedNodeRuntimePath } from '../../cerudend-distribution/prebuilds/build-cerudend-node.mjs'
import { ensurePinnedNodeExecutable } from '../../cerudend-distribution/prebuilds/pinned-node-downloads.mjs'
import { currentTarget } from '../../cerudend-distribution/prebuilds/server-build-target.mjs'
import { UNIT_INCLUDE } from './dependency-graph/ci-unit-files.mjs'
import { runProcessSync } from '@ceruden/process-host'
import { describeProcessFailure } from '../../tool-invocation/process-failure-message.mjs'
import {
  nodeServerTestPaths,
  REQUIRED_TEST_INPUTS_ENV
} from '../../node-server/qualification/node-server-test-paths.mjs'

const root = resolve(import.meta.dirname, '../../../..')
const target = currentTarget()
const artifact = process.argv.includes('--artifact')
const testArgs = process.argv.slice(2).filter((arg) => arg !== '--artifact')
const packageDir = join(root, 'out', 'cerudend')
const runtimePath = artifact
  ? packagedNodeRuntimePath(packageDir, target)
  : await ensurePinnedNodeExecutable({ target })
// Require lane-declared packaged runtime inputs; their tests must fail on absence instead of silently skipping.
const env = {
  ...process.env,
  CERUDEN_BACKGROUND_LAUNCH: '1',
  CERUDEN_PINNED_NODE: runtimePath,
  [REQUIRED_TEST_INPUTS_ENV]: artifact ? 'artifact' : ''
}

function run(program, args) {
  const result = runProcessSync({
    program,
    args,
    cwd: root,
    env,
    stdio: 'inherit',
    timeoutMs: null
  })
  if (result.code !== 0) {
    process.exit(result.code ?? 1)
  }
}

if (artifact) {
  const nonce = randomUUID()
  const result = runProcessSync({
    program: runtimePath,
    args: [
      join(packageDir, CERUDEND_SERVER_ENTRY_FILENAME),
      CERUDEND_PROFILE_PREFLIGHT_FLAG,
      nonce
    ],
    cwd: root,
    env,
    timeoutMs: 90_000
  })
  if (result.code !== 0 || result.timedOut || result.outputTruncated) {
    throw new Error(`Bundled runtime readiness failed: ${describeProcessFailure(result)}`)
  }
  const response = parseCerudendProfilePreflight(
    result.stdout,
    nonce,
    { runtime: 'node', runtimeVersion: NODE_RUNTIME_PIN.version },
    readFileSync(join(packageDir, CERUDEND_VERSION_FILENAME), 'utf8').trim()
  )
  process.stdout.write(`${JSON.stringify({ target, ...response })}\n`)

  assertBundledCliPlansSkillInstall()
}
run(runtimePath, [
  join(root, 'node_modules/vitest/vitest.mjs'),
  'run',
  '--config',
  'config/vitest.config.ts',
  ...(testArgs.length > 0 ? testArgs : defaultTestArgs())
])

function defaultTestArgs() {
  // Vitest 5 ignores CLI --exclude for inline projects; resolve/filter substring selectors first. Electron probes belong in desktop jobs, not displayless containers.
  const selectors = nodeServerTestPaths()
  return globSync(UNIT_INCLUDE, { cwd: root })
    .map((path) => path.replaceAll('\\', '/'))
    .filter((path) => selectors.some((selector) => path.includes(selector)))
    .filter((path) => !path.endsWith('.electron.test.ts'))
    .sort()
}

/** The server's own CLI must plan an install of Ceruden's bundled skills, offline and npx-free. */
function assertBundledCliPlansSkillInstall() {
  // Why the real path: the planner reports real paths, and macOS tmpdir is a /var symlink.
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'cerudend-skills-home-')))
  const { CERUDEN_CLI_CWD: _forwarded, ...hostEnv } = env
  try {
    const cli = runProcessSync({
      program: runtimePath,
      args: [
        join(packageDir, CERUDEND_CLI_ENTRY_FILENAME),
        'skills',
        'install',
        '--skill',
        'ceruden-cli',
        '--agent',
        'universal',
        '--dry-run',
        '--json'
      ],
      cwd: home,
      env: { ...hostEnv, HOME: home, USERPROFILE: home },
      timeoutMs: 90_000
    })
    const failure = describeProcessFailure(cli)
    if (cli.code !== 0 || cli.timedOut || cli.outputTruncated) {
      throw new Error(`Bundled CLI skills dry-run failed: ${failure}`)
    }
    const result = JSON.parse(cli.stdout)
    const ops = result.plan?.skills?.find((skill) => skill.name === 'ceruden-cli')?.ops ?? []
    if (
      result.executed !== false ||
      !/^[0-9a-f]{64}$/.test(result.planDigest) ||
      ops.length === 0 ||
      !ops.every((op) => op.path.startsWith(home))
    ) {
      throw new Error(`Bundled CLI did not plan ceruden-cli into ${home}: ${cli.stdout}`)
    }
    if (readdirSync(home).length > 0) {
      throw new Error(
        `Bundled CLI skills dry-run wrote into ${home}: ${readdirSync(home).join(', ')}`
      )
    }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}
