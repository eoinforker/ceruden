import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createElectronHomeIsolation } from '../electron-fixtures/electron-home-isolation'

const execFileAsync = promisify(execFile)
const RUNTIME_METADATA_FILE = 'ceruden-runtime.json'
let cerudenDevUserDataPath: string | null = null
let cerudenServeProcess: ChildProcess | null = null
let cerudenServeStdout = ''
let cerudenServeStderr = ''

export type CliResult = {
  stdout: string
  stderr: string
}

type RunCerudenCliOptions = {
  retryMissingRuntimeMetadata?: boolean
}

export async function runCerudenCli(
  args: string[],
  options: RunCerudenCliOptions = {}
): Promise<CliResult> {
  try {
    return await runCerudenCliOnce(args)
  } catch (error) {
    if (
      options.retryMissingRuntimeMetadata !== false &&
      isMissingRuntimeMetadataError(args, error)
    ) {
      // Windows can lose the dev runtime while launching the fixture app; reopen once before the desktop action.
      await ensureCerudenRuntimeLaunched()
      return await runCerudenCliOnce(args)
    }
    throw error
  }
}

async function runCerudenCliOnce(args: string[]): Promise<CliResult> {
  const devCli = join(process.cwd(), 'config/scripts/development/launch/ceruden-dev.mjs')
  const command = process.env.CERUDEN_COMPUTER_CLI ?? process.execPath
  const cliArgs = process.env.CERUDEN_COMPUTER_CLI ? args : [devCli, ...args]
  const env = process.env.CERUDEN_COMPUTER_CLI
    ? { ...process.env }
    : await createComputerE2ERuntimeEnv()
  try {
    const result = await execFileAsync(command, cliArgs, {
      env,
      maxBuffer: 20 * 1024 * 1024
    })
    return { stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    if (error && typeof error === 'object' && 'stdout' in error && 'stderr' in error) {
      const output = error as { message: string; stdout: string; stderr: string }
      throw new Error(`${output.message}\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`)
    }
    throw error
  }
}

export async function ensureCerudenRuntimeLaunched(): Promise<void> {
  if (!process.env.CERUDEN_COMPUTER_CLI && process.platform === 'win32') {
    await ensureCerudenRuntimeServed()
    return
  }
  await runCerudenCli(['open', '--json'], { retryMissingRuntimeMetadata: false })
  await waitForCerudenRuntimeReady()
}

export async function stopCerudenRuntime(): Promise<void> {
  const processToStop = cerudenServeProcess
  if (!processToStop?.pid) {
    return
  }
  cerudenServeProcess = null
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/PID', String(processToStop.pid), '/T', '/F'])
    } catch {
      // The foreground test runtime may already have exited.
    }
    return
  }
  processToStop.kill()
}

export function parseJsonOutput<T>(stdout: string): T {
  return JSON.parse(stdout) as T
}

async function getComputerE2eCerudenDevUserDataPath(): Promise<string> {
  if (!cerudenDevUserDataPath) {
    // Use a fresh profile so a retained dev runtime cannot execute stale provider code.
    cerudenDevUserDataPath = await mkdtemp(join(tmpdir(), 'ceruden-computer-runtime-'))
  }
  return cerudenDevUserDataPath
}

async function waitForCerudenRuntimeReady(): Promise<void> {
  const userDataPath = await getComputerE2eCerudenDevUserDataPath()
  const metadataPath = join(userDataPath, RUNTIME_METADATA_FILE)
  const deadline = Date.now() + 15000
  let lastError: unknown = null

  while (Date.now() < deadline) {
    try {
      await access(metadataPath)
      const status = parseJsonOutput<{
        result: { runtime: { reachable: boolean } }
      }>((await runCerudenCli(['status', '--json'], { retryMissingRuntimeMetadata: false })).stdout)
      if (status.result.runtime.reachable) {
        return
      }
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }

  const detail = [
    lastError instanceof Error ? `Last error: ${lastError.message}` : null,
    cerudenServeStdout.trim() ? `serve stdout: ${cerudenServeStdout.trim()}` : null,
    cerudenServeStderr.trim() ? `serve stderr: ${cerudenServeStderr.trim()}` : null
  ]
    .filter(Boolean)
    .join(' ')
  throw new Error(`Ceruden runtime metadata was not ready at ${metadataPath}.${detail}`)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureCerudenRuntimeServed(): Promise<void> {
  if (!cerudenServeProcess || cerudenServeProcess.exitCode !== null) {
    const devCli = join(process.cwd(), 'config/scripts/development/launch/ceruden-dev.mjs')
    const env = await createComputerE2ERuntimeEnv()
    cerudenServeStdout = ''
    cerudenServeStderr = ''
    cerudenServeProcess = spawn(process.execPath, [devCli, 'serve', '--no-pairing', '--json'], {
      env,
      windowsHide: true
    })
    cerudenServeProcess.stdout?.on('data', (chunk) => {
      cerudenServeStdout += String(chunk)
    })
    cerudenServeProcess.stderr?.on('data', (chunk) => {
      cerudenServeStderr += String(chunk)
    })
    cerudenServeProcess.once('exit', () => {
      cerudenServeProcess = null
    })
    process.once('exit', () => {
      cerudenServeProcess?.kill()
    })
  }
  await waitForCerudenRuntimeReady()
}

async function createComputerE2ERuntimeEnv(): Promise<NodeJS.ProcessEnv> {
  const userDataDir =
    process.env.CERUDEN_DEV_USER_DATA_PATH ?? (await getComputerE2eCerudenDevUserDataPath())
  // Strip ELECTRON_RUN_AS_NODE or the Electron child runs as plain Node.
  const { ELECTRON_RUN_AS_NODE: _electronRunAsNode, ...inheritedEnv } = process.env
  void _electronRunAsNode
  const isolation = createElectronHomeIsolation({
    inheritedEnv,
    launchEnv: {},
    extraEnv: {},
    userDataDir
  })
  return {
    ...isolation.env,
    // Keep CLI and Electron on the same runtime metadata while fixture HOME/Codex isolation remains in force.
    CERUDEN_DEV_USER_DATA_PATH: userDataDir
  }
}

function isMissingRuntimeMetadataError(args: string[], error: unknown): boolean {
  if (args[0] !== 'computer') {
    return false
  }
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return false
  }
  const message = String((error as { message?: unknown }).message)
  return (
    message.includes('"code": "runtime_unavailable"') &&
    message.includes('Could not read Ceruden runtime metadata')
  )
}
