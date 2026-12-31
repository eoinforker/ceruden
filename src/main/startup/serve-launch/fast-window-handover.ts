import { randomUUID } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { basename, join } from 'node:path'
import { isProcessAlive } from '../../daemon/endpoint/identity/daemon-process-inspection'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import {
  readCerudendInstanceLockRecord,
  type CerudendLockRecord
} from '../../cerudend/instance-lock/cerudend-instance-lock-record'
import { watchedDirectoryDeletionCheck } from '../../../shared/file-watch/windows-deleted-directory-watch'

export const FAST_WINDOW_HANDOVER_REQUEST_FILENAME = 'fast-window-handover.req'
const HANDOVER_POLL_MS = 25
const DEFAULT_HANDOVER_TIMEOUT_MS = 12_000
const MAX_HANDOVER_REQUEST_BYTES = 2_048

type FastWindowHandoverRequest = {
  pid: number
  nonce: string
}

export type FastWindowHandoverWatcher = {
  checkNow(): Promise<void>
  close(): void
}

function currentLockIdentity(): string {
  return process.platform === 'win32'
    ? (userInfo().username ?? 'unknown')
    : String(process.getuid?.() ?? 'unknown')
}

function handoverRequestPath(userDataPath: string): string {
  return join(userDataPath, FAST_WINDOW_HANDOVER_REQUEST_FILENAME)
}

function parseHandoverRequest(raw: string | null): FastWindowHandoverRequest | null {
  if (!raw || raw.length > MAX_HANDOVER_REQUEST_BYTES) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'pid' in parsed &&
      'nonce' in parsed &&
      typeof parsed.pid === 'number' &&
      Number.isInteger(parsed.pid) &&
      parsed.pid > 0 &&
      typeof parsed.nonce === 'string' &&
      parsed.nonce.length > 0
    ) {
      return { pid: parsed.pid, nonce: parsed.nonce }
    }
  } catch {
    // Missing or partially written request file.
  }
  return null
}

async function readHandoverRequestAsync(
  filePath: string
): Promise<FastWindowHandoverRequest | null> {
  try {
    return parseHandoverRequest(await readFile(filePath, 'utf8'))
  } catch {
    return null
  }
}

function delayAsync(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Watches for a full-window desktop launch requesting clean handover from this pure-Node fast-window engine.
 * Uses fs.watch + async fs/promises without polling timers so idle CPU stays at 0%.
 */
export function watchFastWindowHandover(options: {
  userDataPath: string
  pid: number
  nonce: string
  onHandover: () => void
}): FastWindowHandoverWatcher {
  const targetPath = handoverRequestPath(options.userDataPath)
  let closed = false
  let triggered = false
  let watcher: FSWatcher | null = null

  const close = (): void => {
    closed = true
    watcher?.close()
    watcher = null
  }

  const checkNow = async (): Promise<void> => {
    if (closed || triggered) {
      return
    }
    const req = await readHandoverRequestAsync(targetPath)
    if (closed || triggered || !req || req.pid !== options.pid || req.nonce !== options.nonce) {
      return
    }
    triggered = true
    close()
    await unlink(targetPath).catch(() => {})
    options.onHandover()
  }

  const isDirectoryDeleted = watchedDirectoryDeletionCheck(options.userDataPath)
  try {
    watcher = watch(options.userDataPath, (event, changed) => {
      if (isDirectoryDeleted(event, changed)) {
        close()
        return
      }
      if (!changed || basename(String(changed)).startsWith(FAST_WINDOW_HANDOVER_REQUEST_FILENAME)) {
        void checkNow()
      }
    })
    watcher.on('error', () => {
      close()
    })
    watcher.unref()
  } catch {
    // Directory watch failure still allows checkNow() at startup boundaries.
  }

  void checkNow()
  return { checkNow, close }
}

/** Returns the live behind-fast-window lock holder for this user, or null if another runtime owns the profile. */
export function readFastWindowLockHolder(
  userDataPath: string,
  identity: string = currentLockIdentity()
): CerudendLockRecord | null {
  const record = readCerudendInstanceLockRecord(join(userDataPath, CERUDEND_LOCK_FILE_NAME))
  if (
    !record ||
    record.behindFastWindow !== true ||
    record.pid === process.pid ||
    record.identity !== identity
  ) {
    return null
  }
  return record
}

/**
 * Signals the pure-Node behind-fast-window engine asynchronously to flush state, release the
 * profile lock, and exit with ANOTHER_RUNS so full Electron can seamlessly take over the profile.
 */
export async function requestFastWindowHandover<TResult extends { state: string }>(options: {
  userDataPath: string
  holder: CerudendLockRecord
  retryAcquire: () => TResult
  timeoutMs?: number
  pollMs?: number
  delay?: (ms: number) => Promise<void>
  processIsAlive?: (pid: number) => boolean
}): Promise<TResult | null> {
  const { userDataPath, holder, retryAcquire } = options
  const timeoutMs = options.timeoutMs ?? DEFAULT_HANDOVER_TIMEOUT_MS
  const pollMs = options.pollMs ?? HANDOVER_POLL_MS
  const delay = options.delay ?? delayAsync
  const checkAlive = options.processIsAlive ?? isProcessAlive
  const targetPath = handoverRequestPath(userDataPath)
  const stagedPath = `${targetPath}.${process.pid}.${randomUUID()}.tmp`
  const payload = JSON.stringify({ pid: holder.pid, nonce: holder.nonce })

  try {
    await writeFile(stagedPath, payload, { encoding: 'utf8', mode: 0o600 })
    await rename(stagedPath, targetPath)
  } catch {
    await unlink(stagedPath).catch(() => {})
    return null
  }

  const deadline = Date.now() + timeoutMs
  try {
    while (Date.now() < deadline) {
      await delay(pollMs)
      const attempt = retryAcquire()
      if (attempt.state !== 'held') {
        return attempt
      }
      if (!checkAlive(holder.pid)) {
        const afterExit = retryAcquire()
        if (afterExit.state !== 'held') {
          return afterExit
        }
      }
    }
    return retryAcquire()
  } finally {
    const remaining = await readHandoverRequestAsync(targetPath)
    if (remaining && remaining.pid === holder.pid && remaining.nonce === holder.nonce) {
      await unlink(targetPath).catch(() => {})
    }
  }
}
