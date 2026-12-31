import { StringDecoder } from 'node:string_decoder'
import {
  CerudendHostUnsupportedError,
  CerudendStdioBridgeUnavailableError
} from '../../cerudend/diagnostics/cerudend-host-unavailable'
import { resolveCerudendRemoteContext } from '../install/cerudend-remote-context'
import { cerudendWindowsHomeOpCommand } from '../install/cerudend-remote-windows-node'
import {
  cerudendBashStdioBridgeCommand,
  cerudendPosixStdioBridgeCommand,
  type CerudendStdioBridgeMode
} from './cerudend-stdio-bridge-script'
import {
  CerudendStdioBridgeDecoder,
  type CerudendStdioBridgeSignal
} from './cerudend-stdio-bridge-stream'
import {
  isWslCerudendHostTarget,
  type CerudendHostTransport
} from '../install/cerudend-host-transport'
import type { RemoteCommandChannel } from '../install/remote-install-transport'
import { isWindowsRemoteHost } from '../../ssh/remote-host/ssh-remote-platform'
import { detectRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform-detection'

export type CerudendStdioBridge = {
  command: string
  mode: CerudendStdioBridgeMode
  wrapCommand: boolean
}

const CERUDEND_STDIO_BRIDGE_CHECK_TIMEOUT_MS = 20_000
const MAX_STDERR_TAIL_CHARS = 2_000
// POSIX shells and cmd.exe report a command they cannot find with these.
const COMMAND_NOT_FOUND_EXITS: ReadonlySet<number | null> = new Set([127, 9009])

export async function resolveCerudendStdioBridge(
  conn: CerudendHostTransport,
  port: number
): Promise<CerudendStdioBridge> {
  // WSL deploy already proved a POSIX Linux host; avoid redundant probing.
  if (isWslCerudendHostTarget(conn.getTarget())) {
    return { command: cerudendBashStdioBridgeCommand(port), mode: 'raw', wrapCommand: true }
  }
  const host = await detectRemoteHostPlatform(conn)
  if (!host) {
    throw new CerudendHostUnsupportedError(
      'Ceruden’s server doesn’t support this SSH host’s platform.'
    )
  }
  if (!isWindowsRemoteHost(host)) {
    return { command: cerudendPosixStdioBridgeCommand(port), mode: 'raw', wrapCommand: true }
  }
  const target = conn.getTarget()
  // Stage this client's pinned node.exe/script because app updates may change them.
  const context = await resolveCerudendRemoteContext(target, conn, undefined, host)
  return {
    command: cerudendWindowsHomeOpCommand(host, context.remoteHome, 'stdio-bridge', [String(port)]),
    mode: 'base64',
    wrapCommand: host.commandDialect !== 'powershell'
  }
}

export function openCerudendStdioBridgeChannel(
  conn: CerudendHostTransport,
  bridge: CerudendStdioBridge
): Promise<RemoteCommandChannel> {
  return conn.exec(bridge.command, { wrapCommand: bridge.wrapCommand })
}

function closeQuietly(channel: RemoteCommandChannel): void {
  try {
    channel.close()
  } catch {}
}

/** Any sentinel proves the bridge executable, even if cerudend refuses connection. Only reported command-not-found proves permanent unsupported status; other failures stay unverifiable. */
export async function checkCerudendStdioBridge(
  conn: CerudendHostTransport,
  bridge: CerudendStdioBridge,
  timeoutMs = CERUDEND_STDIO_BRIDGE_CHECK_TIMEOUT_MS
): Promise<'running' | 'unverifiable'> {
  let channel: RemoteCommandChannel
  try {
    channel = await openCerudendStdioBridgeChannel(conn, bridge)
  } catch {
    return 'unverifiable'
  }
  const decoder = new CerudendStdioBridgeDecoder(bridge.mode)
  let stderr = ''
  const stderrDecoder = new StringDecoder('utf8')
  let exitCode: number | null = null
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = setTimeout(() => settle('unverifiable'), timeoutMs)
    function settle(verdict: 'running' | 'unverifiable' | Error): void {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(timer)
      closeQuietly(channel)
      decoder.destroy()
      if (verdict instanceof Error) {
        reject(verdict)
      } else {
        resolve(verdict)
      }
    }
    const unavailable = (detail: string): Error =>
      new CerudendStdioBridgeUnavailableError(
        `The SSH host could not run the stdio bridge for this host’s Ceruden server: ${detail}`
      )
    decoder.on('signal', (signal: CerudendStdioBridgeSignal) => {
      settle(signal === 'no-node' ? unavailable('no pinned Node runtime') : 'running')
    })
    decoder.on('error', () => settle('unverifiable'))
    decoder.resume()
    channel.pipe(decoder)
    channel.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + stderrDecoder.write(chunk)).slice(-MAX_STDERR_TAIL_CHARS)
    })
    channel.on('exit', (code: unknown) => {
      exitCode = typeof code === 'number' ? code : null
    })
    channel.on('close', () => {
      stderr += stderrDecoder.end()
      // Only command-not-found is permanent; lost channels or interrupted script/runtime execution prove nothing.
      settle(
        COMMAND_NOT_FOUND_EXITS.has(exitCode)
          ? unavailable(`exit ${exitCode}${stderr.trim() ? `: ${stderr.trim()}` : ''}`)
          : 'unverifiable'
      )
    })
    channel.on('error', () => settle('unverifiable'))
  })
}
