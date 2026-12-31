// The thread a new bot is being made from. The dialog is mounted once, outside the chat, so it outlives the tab.
import { useSyncExternalStore } from 'react'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'

export type ThreadToBotRequest = {
  agent: TuiAgent
  worktreeId: string
  title?: string
  prompt: string
  /** Opens the thread itself in the bot's workspace; false falls back to its context as a draft. */
  openChat?: (worktreeId: string) => Promise<boolean>
}

let request: { thread: ThreadToBotRequest; key: number } | null = null
let opened = 0
const listeners = new Set<() => void>()

function publish(next: typeof request): void {
  request = next
  for (const listener of listeners) {
    listener()
  }
}

export function openThreadToBot(thread: ThreadToBotRequest): void {
  opened += 1
  publish({ thread, key: opened })
}

export function closeThreadToBot(): void {
  publish(null)
}

export function useThreadToBotRequest(): typeof request {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => request
  )
}
