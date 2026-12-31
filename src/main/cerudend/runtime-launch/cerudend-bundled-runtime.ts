import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { constants } from 'node:os'
import { spawnProcess } from '@ceruden/process-host'
import {
  isBunCompiledExecutable,
  resolveCerudendInstallRoot
} from '../host-runtime/cerudend-app-paths'
import { CERUDEND_EXIT_CONFIGURATION } from '../serve-startup/cerudend-configuration-exit'
import {
  CERUDEND_NODE_RUNTIME_MARKER_FILENAME,
  CERUDEND_SERVER_TARGET_FILENAME,
  CERUDEND_VERSION_FILENAME,
  cerudendNodeRuntimeRelativePath
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { cerudendStandaloneExecutable } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { NODE_RUNTIME_PIN, nodeRuntimeAsset } from '../../../shared/node-runtime/node-runtime-pin'

export class CerudendBundledRuntimeError extends Error {}
export const CERUDEND_BUNDLED_LAUNCHER_ENV = 'CERUDEN_BUNDLED_LAUNCHER_CHANNEL'

/** Null for unpackaged entries; reject torn/foreign runtime references in packaged slots. */
export function resolveBundledCerudendRuntime(directory: string): string | null {
  const markerPath = join(directory, CERUDEND_NODE_RUNTIME_MARKER_FILENAME)
  const targetPath = join(directory, CERUDEND_SERVER_TARGET_FILENAME)
  const hasMarker = existsSync(markerPath)
  const hasTarget = existsSync(targetPath)
  if (!hasMarker && isBunCompiledExecutable()) {
    return join(directory, cerudendStandaloneExecutable(process.platform))
  }
  if (!hasMarker && !hasTarget) {
    if (!existsSync(join(directory, CERUDEND_VERSION_FILENAME))) {
      return null
    }
  }
  if (!hasTarget) {
    throw new CerudendBundledRuntimeError('The bundled Ceruden runtime target is missing')
  }
  if (!hasMarker) {
    throw new CerudendBundledRuntimeError('The bundled Ceruden runtime reference is missing')
  }
  const target = readFileSync(targetPath, 'utf8').trim()
  // Compat targets use the same Node version built for older glibc.
  const asset = nodeRuntimeAsset(target)
  if (!asset) {
    throw new CerudendBundledRuntimeError(
      `The bundled Ceruden runtime target is invalid: ${target}`
    )
  }
  const executableSha256 = readFileSync(markerPath, 'utf8').trim()
  // Validate the exact runtime pin: this marker becomes a path segment.
  if (executableSha256 !== asset.executableSha256) {
    throw new CerudendBundledRuntimeError(
      `The bundled Ceruden runtime reference does not name Node ${NODE_RUNTIME_PIN.version}`
    )
  }
  const runtime = join(directory, ...cerudendNodeRuntimeRelativePath(target, executableSha256))
  if (!existsSync(runtime)) {
    throw new CerudendBundledRuntimeError('The bundled Ceruden runtime is missing')
  }
  return runtime
}

export function resolveBundledCerudendSlot(script = process.argv[1]): string {
  return resolveCerudendInstallRoot(
    isBunCompiledExecutable(script) ? script : script && realpathSync(script)
  )
}

export function isRunningAsBundledCerudendRuntime(directory: string): boolean {
  const runtime = resolveBundledCerudendRuntime(directory)
  return runtime !== null && realpathSync(process.execPath) === realpathSync(runtime)
}

/** Reject substituted runtimes before opening profile state. */
export function assertCerudendServerRuntime(): void {
  if (isBunCompiledExecutable()) {
    return
  }
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new CerudendBundledRuntimeError('The Ceruden server requires Node.js 24 or newer')
  }
  const directory = resolveBundledCerudendSlot()
  const runtime = resolveBundledCerudendRuntime(directory)
  if (runtime && !isRunningAsBundledCerudendRuntime(directory)) {
    throw new CerudendBundledRuntimeError(
      'Start the Ceruden server with its bundled Node.js runtime'
    )
  }
  if (runtime && process.versions.node !== NODE_RUNTIME_PIN.version) {
    throw new CerudendBundledRuntimeError(
      `The bundled Ceruden runtime must be Node ${NODE_RUNTIME_PIN.version}`
    )
  }
}

/** Hand old service commands to pinned Node before they can open profile state. */
export function handoffToBundledCerudend(): boolean {
  const script = process.argv[1]
  if (!script) {
    return false
  }
  const entry = realpathSync(script)
  const runtime = resolveBundledCerudendRuntime(dirname(entry))
  if (!runtime) {
    return false
  }
  if (realpathSync(process.execPath) === realpathSync(runtime)) {
    if (process.versions.node !== NODE_RUNTIME_PIN.version) {
      throw new CerudendBundledRuntimeError(
        `The bundled Ceruden runtime must be Node ${NODE_RUNTIME_PIN.version}`
      )
    }
    return false
  }
  const child = spawnProcess({
    program: runtime,
    args: [entry, ...process.argv.slice(2)],
    env: { ...process.env, [CERUDEND_BUNDLED_LAUNCHER_ENV]: '1' },
    // Detach so Windows child jobs cannot kill the runtime before launcher-disconnect cleanup.
    detached: true,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc']
  })
  // Node resets nohup; stop through INT/TERM or owner loss instead.
  const ignoreHangup = (): void => {}
  if (process.platform !== 'win32') {
    process.on('SIGHUP', ignoreHangup)
  }
  const forwards = (['SIGINT', 'SIGTERM'] as const).map((signal) => {
    const forward = (): void => {
      if (process.platform === 'win32') {
        // Detached Windows children have their own console; disconnect allows durable shutdown.
        if (child.connected) {
          child.disconnect()
        }
      } else {
        child.kill(signal)
      }
    }
    process.on(signal, forward)
    return { signal, forward }
  })
  const cleanup = (): void => {
    process.off('SIGHUP', ignoreHangup)
    for (const { signal, forward } of forwards) {
      process.off(signal, forward)
    }
  }
  child.once('error', (error) => {
    cleanup()
    console.error('cerudend: could not start the bundled runtime:', error.message)
    process.exit(CERUDEND_EXIT_CONFIGURATION)
  })
  child.once('exit', (code, signal) => {
    cleanup()
    if (signal && process.platform !== 'win32') {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? (signal ? 128 + constants.signals[signal] : 1))
  })
  return true
}
