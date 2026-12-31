// Decorate logged errors with a bounded redacted host tail, never telemetry; missing host evidence preserves the original failure.
import { redactString } from '../../../shared/observability/redactor'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CERUDEND_LOG_FILENAME } from './cerudend-remote-host-support'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  cerudendWindowsSlotOpCommand,
  readCerudendWindowsEncodedAnswer
} from './cerudend-remote-windows-node'
import { CERUDEND_WINDOWS_LOG_TAIL_MARKER } from '../host-state/cerudend-windows-host-script'
import type { CerudendRemoteExecTarget } from './cerudend-remote-runtime-control'

export const CERUDEND_LOG_TAIL_LINES = 40
export const CERUDEND_LOG_TAIL_MAX_BYTES = 8 * 1024
// Error decoration must not add an unbounded delay.
const CERUDEND_LOG_TAIL_TIMEOUT_MS = 10_000

export function cerudendLogTailCommand(host: RemoteHostPlatform, slotDir: string): string {
  const log = joinRemotePath(host, slotDir, CERUDEND_LOG_FILENAME)
  if (isWindowsRemoteHost(host)) {
    return cerudendWindowsSlotOpCommand(host, slotDir, 'log-tail', [
      log,
      String(CERUDEND_LOG_TAIL_MAX_BYTES)
    ])
  }
  return `tail -c ${CERUDEND_LOG_TAIL_MAX_BYTES} ${quotePosixShell(log)} 2>/dev/null || true`
}

export function parseCerudendLogTail(host: RemoteHostPlatform, output: string): string | null {
  const raw = isWindowsRemoteHost(host)
    ? (readCerudendWindowsEncodedAnswer(output, CERUDEND_WINDOWS_LOG_TAIL_MARKER) ?? '')
    : output
  const bounded = Buffer.from(raw, 'utf8').subarray(-CERUDEND_LOG_TAIL_MAX_BYTES).toString('utf8')
  const lines = bounded.replace(/\s+$/u, '').split(/\r?\n/u).slice(-CERUDEND_LOG_TAIL_LINES)
  const tail = redactString(lines.join('\n'))
  return tail.trim() ? tail : null
}

async function readCerudendLogTail(
  target: CerudendRemoteExecTarget,
  slotDir: string
): Promise<string | null> {
  try {
    // Observe cancellation failures without reusing the already-aborted request signal.
    const output = await execCommand(target.conn, cerudendLogTailCommand(target.host, slotDir), {
      wrapCommand: target.host.commandDialect !== 'powershell',
      timeoutMs: CERUDEND_LOG_TAIL_TIMEOUT_MS
    })
    return parseCerudendLogTail(target.host, output)
  } catch (error) {
    console.warn('[ssh] Could not read the cerudend.log tail:', error)
    return null
  }
}

export async function withCerudendLogTail(
  target: CerudendRemoteExecTarget,
  slotDir: string,
  message: string
): Promise<string> {
  const tail = await readCerudendLogTail(target, slotDir)
  return tail ? `${message}\nLast lines of cerudend.log:\n${tail}` : message
}
