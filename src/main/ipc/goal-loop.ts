import { app, BrowserWindow } from 'electron'
import type { GoalLoopChangedEvent, GoalLoopState } from '../../shared/native-chat/goal-loop-types'
import {
  disposeGoalLoopCoordinator,
  getGoalLoopCoordinator
} from '../native-chat/goal-loop/goal-loop-service'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'

export const GOAL_LOOP_IPC_CHANNELS = [
  'nativeChat:goalLoopGet',
  'nativeChat:goalLoopStart',
  'nativeChat:goalLoopPause',
  'nativeChat:goalLoopResume',
  'nativeChat:goalLoopClear'
] as const

export const GOAL_LOOP_CHANGED_EVENT_CHANNEL = 'nativeChat:goalLoopChanged'

let broadcastSubscribed = false

function broadcastGoalLoopChanged(event: GoalLoopChangedEvent): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(GOAL_LOOP_CHANGED_EVENT_CHANNEL, event)
    }
  }
}

function ensureBroadcastSubscribed(): void {
  if (broadcastSubscribed) {
    return
  }
  broadcastSubscribed = true
  getGoalLoopCoordinator().onChanged(broadcastGoalLoopChanged)
  app.once('will-quit', () => {
    disposeGoalLoopCoordinator()
  })
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function registerGoalLoopHandleChannels(ipc: IpcHandleRegistrar): void {
  ensureBroadcastSubscribed()

  ipc.handle(
    'nativeChat:goalLoopGet',
    (_event, args: { sessionId?: unknown } | undefined): GoalLoopState | null => {
      const sessionId = asNonEmptyString(args?.sessionId)
      if (!sessionId) {
        return null
      }
      return getGoalLoopCoordinator().get(sessionId)
    }
  )

  ipc.handle(
    'nativeChat:goalLoopStart',
    (
      _event,
      args:
        | {
            sessionId?: unknown
            criteria?: unknown
            verifyCommand?: unknown
            maxIterations?: unknown
            sendInitial?: unknown
          }
        | undefined
    ): GoalLoopState | null => {
      const sessionId = asNonEmptyString(args?.sessionId)
      const criteria = asNonEmptyString(args?.criteria)
      if (!sessionId || !criteria) {
        return null
      }
      const verifyCommand = asNonEmptyString(args?.verifyCommand) ?? undefined
      const maxIterations =
        typeof args?.maxIterations === 'number' && Number.isFinite(args.maxIterations)
          ? args.maxIterations
          : undefined
      const sendInitial = typeof args?.sendInitial === 'boolean' ? args.sendInitial : undefined
      return getGoalLoopCoordinator().start(sessionId, criteria, {
        verifyCommand,
        maxIterations,
        sendInitial
      })
    }
  )

  ipc.handle(
    'nativeChat:goalLoopPause',
    (_event, args: { sessionId?: unknown } | undefined): GoalLoopState | null => {
      const sessionId = asNonEmptyString(args?.sessionId)
      if (!sessionId) {
        return null
      }
      return getGoalLoopCoordinator().pause(sessionId)
    }
  )

  ipc.handle(
    'nativeChat:goalLoopResume',
    (
      _event,
      args: { sessionId?: unknown; triggerFollowUp?: unknown } | undefined
    ): GoalLoopState | null => {
      const sessionId = asNonEmptyString(args?.sessionId)
      if (!sessionId) {
        return null
      }
      return getGoalLoopCoordinator().resume(sessionId, {
        triggerFollowUp: args?.triggerFollowUp === true
      })
    }
  )

  ipc.handle(
    'nativeChat:goalLoopClear',
    (_event, args: { sessionId?: unknown } | undefined): boolean => {
      const sessionId = asNonEmptyString(args?.sessionId)
      if (!sessionId) {
        return false
      }
      return getGoalLoopCoordinator().clear(sessionId)
    }
  )
}
