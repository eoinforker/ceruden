import { BrowserWindow } from 'electron'
import type { PrWatchEvent, PrWatchStatus, PrWatchTarget } from '../../../shared/git/pr-watch-types'
import { getPrWatchService } from '../../git/pr-watch/pr-watch-singleton'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export const PR_WATCH_IPC_CHANNELS = [
  'gh:prWatchStart',
  'gh:prWatchStop',
  'gh:prWatchStatus',
  'gh:prWatchList'
] as const

export const PR_WATCH_EVENT_CHANNEL = 'gh:prWatchEvent'

let broadcastSubscribed = false

function broadcastPrWatchEvent(event: PrWatchEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(PR_WATCH_EVENT_CHANNEL, event)
    }
  }
}

function ensureBroadcastSubscribed(): void {
  if (broadcastSubscribed) {
    return
  }
  broadcastSubscribed = true
  getPrWatchService().onEvent(broadcastPrWatchEvent)
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function asPositiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null
}

export function registerPrWatchHandlers(ipc: IpcHandleRegistrar): void {
  ensureBroadcastSubscribed()

  ipc.handle(
    'gh:prWatchStart',
    (
      _event,
      args:
        | {
            worktreeId?: unknown
            repoPath?: unknown
            prNumber?: unknown
            repoSlug?: unknown
            prUrl?: unknown
          }
        | undefined
    ): PrWatchStatus | null => {
      const worktreeId = asNonEmptyString(args?.worktreeId)
      const repoPath = asNonEmptyString(args?.repoPath)
      const prNumber = asPositiveInt(args?.prNumber)
      if (!worktreeId || !repoPath || prNumber === null) {
        return null
      }
      const target: PrWatchTarget = {
        worktreeId,
        repoPath,
        prNumber,
        repoSlug: asNonEmptyString(args?.repoSlug),
        prUrl: asNonEmptyString(args?.prUrl)
      }
      return getPrWatchService().startWatch(target)
    }
  )

  ipc.handle(
    'gh:prWatchStop',
    (
      _event,
      args: { worktreeId?: unknown; prNumber?: unknown } | undefined
    ): PrWatchStatus | null => {
      const worktreeId = asNonEmptyString(args?.worktreeId)
      const prNumber = asPositiveInt(args?.prNumber)
      if (!worktreeId || prNumber === null) {
        return null
      }
      return getPrWatchService().stopWatch(worktreeId, prNumber)
    }
  )

  ipc.handle(
    'gh:prWatchStatus',
    (
      _event,
      args: { worktreeId?: unknown; prNumber?: unknown } | undefined
    ): PrWatchStatus | null => {
      const worktreeId = asNonEmptyString(args?.worktreeId)
      const prNumber = asPositiveInt(args?.prNumber)
      if (!worktreeId || prNumber === null) {
        return null
      }
      return getPrWatchService().getStatus(worktreeId, prNumber)
    }
  )

  ipc.handle('gh:prWatchList', (): PrWatchStatus[] => getPrWatchService().listStatuses())
}
