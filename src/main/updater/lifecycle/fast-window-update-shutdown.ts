import { lstat, readdir, readFile, readlink } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { isProcessAlive } from '../../daemon/endpoint/identity/daemon-process-inspection'
import {
  readWindowsProcessTableFresh,
  type WindowsProcessRow
} from '../../windows/windows-process-table'

const FAST_WINDOW_EXIT_TIMEOUT_MS = 3_000
const FAST_WINDOW_EXIT_POLL_MS = 100
const WINDOWS_FAST_WINDOW_BINARY = 'ceruden-chat-window.exe'
const LINUX_FAST_WINDOW_BINARY = 'ceruden-chat-window'
const BEHIND_FAST_WINDOW_FLAG = '--behind-fast-window'

export type FastWindowShutdownDeps = {
  platform?: NodeJS.Platform
  currentPid?: number
  currentUid?: number
  readWindowsProcesses?: () => Promise<WindowsProcessRow[]>
  listLinuxProcesses?: () => Promise<LinuxProcessEntry[]>
  signal?: (pid: number) => void
  isAlive?: (pid: number) => boolean
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  timeoutMs?: number
}

export type LinuxProcessEntry = {
  pid: number
  uid: number
  exePath: string
  cmdline: string
}

export type FastWindowShutdownResult = {
  signalled: number[]
  remaining: number[]
}

function normalizeWindowsPath(value: string): string {
  return path.win32.normalize(value).toLowerCase()
}

function extractWindowsExecutable(command: string): string | null {
  const trimmed = command.trimStart()
  if (!trimmed) {
    return null
  }
  if (trimmed.startsWith('"')) {
    const endQuote = trimmed.indexOf('"', 1)
    return endQuote > 1 ? trimmed.slice(1, endQuote) : null
  }
  const exeMatch = /^([a-z]:\\(?:(?!\s+[-/]).)*?\.exe)(?=\s|$)/i.exec(trimmed)
  if (exeMatch) {
    return exeMatch[1]
  }
  const spaceIndex = trimmed.search(/\s/)
  return spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex)
}

function hasBehindFastWindowFlag(command: string): boolean {
  return command.split(command.includes('\0') ? '\0' : /\s+/).includes(BEHIND_FAST_WINDOW_FLAG)
}

function collectWindowsTargets(
  rows: readonly WindowsProcessRow[],
  executable: string,
  currentPid: number
): number[] {
  const ownApp = normalizeWindowsPath(executable)
  const ownFastWindow = normalizeWindowsPath(
    path.win32.join(path.win32.dirname(executable), WINDOWS_FAST_WINDOW_BINARY)
  )
  const fastWindowPids: number[] = []
  const enginePids: number[] = []
  for (const row of rows) {
    if (row.pid === currentPid || !row.command) {
      continue
    }
    const exe = extractWindowsExecutable(row.command)
    if (!exe) {
      continue
    }
    const normalizedExe = normalizeWindowsPath(exe)
    if (normalizedExe === ownFastWindow) {
      fastWindowPids.push(row.pid)
    } else if (normalizedExe === ownApp && hasBehindFastWindowFlag(row.command)) {
      enginePids.push(row.pid)
    }
  }
  // Stop fast-window first so it cannot respawn its behind-fast-window engine during exit.
  return [...fastWindowPids, ...enginePids]
}

async function readLinuxProcEntries(currentUid: number): Promise<LinuxProcessEntry[]> {
  const entries = await readdir('/proc').catch(() => [])
  const results: LinuxProcessEntry[] = []
  for (const entry of entries) {
    if (!/^[1-9]\d*$/.test(entry)) {
      continue
    }
    const pid = Number(entry)
    try {
      const info = await lstat(`/proc/${entry}`)
      if (info.uid !== currentUid) {
        continue
      }
      const exeRaw = await readlink(`/proc/${entry}/exe`)
      const exePath = exeRaw.endsWith(' (deleted)') ? exeRaw.slice(0, -' (deleted)'.length) : exeRaw
      const cmdline = await readFile(`/proc/${entry}/cmdline`, 'utf8').catch(() => '')
      results.push({ pid, uid: info.uid, exePath, cmdline })
    } catch {
      // Process exited or is inaccessible.
    }
  }
  return results
}

function collectLinuxTargets(
  entries: readonly LinuxProcessEntry[],
  executable: string,
  currentPid: number,
  currentUid: number
): number[] {
  const ownApp = path.posix.normalize(executable)
  const ownFastWindow = path.posix.join(path.posix.dirname(ownApp), LINUX_FAST_WINDOW_BINARY)
  const fastWindowPids: number[] = []
  const enginePids: number[] = []
  for (const entry of entries) {
    if (entry.pid === currentPid || entry.uid !== currentUid) {
      continue
    }
    const exePath = path.posix.normalize(entry.exePath)
    if (exePath === ownFastWindow) {
      fastWindowPids.push(entry.pid)
    } else if (exePath === ownApp && hasBehindFastWindowFlag(entry.cmdline)) {
      enginePids.push(entry.pid)
    }
  }
  return [...fastWindowPids, ...enginePids]
}

/**
 * Stops own-install `ceruden-chat-window` and `--behind-fast-window` engines before Windows NSIS
 * or Linux AppImage installation so open fast-window binaries never hold file/mount locks.
 * Fails open on inspection errors so native installers remain the fallback safety net.
 */
export async function stopOwnFastWindowForUpdate(
  executable: string,
  deps: FastWindowShutdownDeps = {}
): Promise<FastWindowShutdownResult> {
  const platform = deps.platform ?? process.platform
  if (platform !== 'win32' && platform !== 'linux') {
    return { signalled: [], remaining: [] }
  }
  const currentPid = deps.currentPid ?? process.pid
  let targets: number[]
  try {
    if (platform === 'win32') {
      const rows = await (deps.readWindowsProcesses ?? readWindowsProcessTableFresh)()
      targets = collectWindowsTargets(rows, executable, currentPid)
    } else {
      const currentUid = deps.currentUid ?? process.getuid?.()
      if (currentUid === undefined) {
        return { signalled: [], remaining: [] }
      }
      const entries = await (deps.listLinuxProcesses ?? (() => readLinuxProcEntries(currentUid)))()
      targets = collectLinuxTargets(entries, executable, currentPid, currentUid)
    }
  } catch {
    return { signalled: [], remaining: [] }
  }
  if (targets.length === 0) {
    return { signalled: [], remaining: [] }
  }

  const signal =
    deps.signal ??
    ((pid: number) => process.kill(pid, platform === 'win32' ? undefined : 'SIGTERM'))
  const signalled: number[] = []
  for (const pid of targets) {
    try {
      signal(pid)
      signalled.push(pid)
    } catch {
      // Already exited or inaccessible.
    }
  }
  if (signalled.length === 0) {
    return { signalled: [], remaining: [] }
  }

  const isAlive = deps.isAlive ?? isProcessAlive
  const now = deps.now ?? Date.now
  const sleep = deps.sleep ?? delay
  const deadline = now() + (deps.timeoutMs ?? FAST_WINDOW_EXIT_TIMEOUT_MS)
  let remaining = signalled.filter((pid) => isAlive(pid))
  while (remaining.length > 0 && now() < deadline) {
    await sleep(FAST_WINDOW_EXIT_POLL_MS)
    remaining = remaining.filter((pid) => isAlive(pid))
  }
  return { signalled, remaining }
}
