import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type { CommentAnchor, CommentThread } from '../../../../shared/studio'

const STORAGE_PREFIX = 'perient.studio.comments.v1:'
const EMPTY_SNAPSHOT: WorkspaceCommentsState = { threads: [], activeThreadId: null }

export type WorkspaceCommentsState = {
  threads: CommentThread[]
  activeThreadId: string | null
}

type AddThreadInput = { pageUrl: string; anchor: CommentAnchor; body: string; author: string }

const cache = new Map<string, WorkspaceCommentsState>()
const listeners = new Map<string, Set<() => void>>()

function getStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const isValidReply = (v: unknown): v is CommentThread['replies'][number] =>
  isRecord(v) &&
  typeof v.id === 'string' &&
  v.id.trim().length > 0 &&
  typeof v.author === 'string' &&
  typeof v.body === 'string' &&
  typeof v.createdAt === 'number' &&
  Number.isFinite(v.createdAt)

const isValidAnchor = (v: unknown): v is CommentAnchor =>
  isRecord(v) &&
  typeof v.selector === 'string' &&
  typeof v.path === 'string' &&
  typeof v.textQuote === 'string'

const isValidThread = (
  v: unknown
): v is Record<string, unknown> & { id: string; anchor: CommentAnchor; replies: unknown[] } =>
  isRecord(v) &&
  typeof v.id === 'string' &&
  v.id.trim().length > 0 &&
  typeof v.body === 'string' &&
  typeof v.author === 'string' &&
  typeof v.number === 'number' &&
  Number.isFinite(v.number) &&
  typeof v.resolved === 'boolean' &&
  isValidAnchor(v.anchor) &&
  Array.isArray(v.replies)

/** Pins saved by earlier versions name the attribute Studio used to stamp. */
const withCurrentIdAttribute = (anchor: CommentAnchor): CommentAnchor => ({
  ...anchor,
  selector: anchor.selector.replace('[data-perient-id=', '[data-ceruden-id=')
})

function readPersistedThreads(workspaceId: string): CommentThread[] {
  const storage = getStorage()
  if (!storage) {
    return []
  }
  try {
    const raw = storage.getItem(`${STORAGE_PREFIX}${workspaceId}`)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (!Array.isArray(parsed)) {
      return []
    }
    const seen = new Set<string>()
    const valid: CommentThread[] = []
    for (const item of parsed) {
      if (!isValidThread(item) || seen.has(item.id)) {
        continue
      }
      seen.add(item.id)
      valid.push({
        ...(item as unknown as CommentThread),
        anchor: withCurrentIdAttribute(item.anchor),
        replies: item.replies.filter(isValidReply)
      })
    }
    return valid
  } catch {
    return []
  }
}

function writePersistedThreads(workspaceId: string, threads: CommentThread[]): void {
  const storage = getStorage()
  if (!storage) {
    return
  }
  try {
    storage.setItem(`${STORAGE_PREFIX}${workspaceId}`, JSON.stringify(threads))
  } catch {
    // Ignore storage quota / privacy-mode failures; in-memory state stays intact.
  }
}

function getState(workspaceId: string): WorkspaceCommentsState {
  if (!workspaceId) {
    return EMPTY_SNAPSHOT
  }
  const existing = cache.get(workspaceId)
  if (existing) {
    return existing
  }
  const initial: WorkspaceCommentsState = {
    threads: readPersistedThreads(workspaceId),
    activeThreadId: null
  }
  cache.set(workspaceId, initial)
  return initial
}

function updateState(
  workspaceId: string,
  updater: (prev: WorkspaceCommentsState) => WorkspaceCommentsState,
  persist: boolean
): void {
  if (!workspaceId) {
    return
  }
  const prev = getState(workspaceId)
  const next = updater(prev)
  if (next === prev) {
    return
  }
  cache.set(workspaceId, next)
  if (persist) {
    writePersistedThreads(workspaceId, next.threads)
  }
  listeners.get(workspaceId)?.forEach((listener) => listener())
}

function subscribe(workspaceId: string, listener: () => void): () => void {
  if (!workspaceId) {
    return () => {}
  }
  const subs = listeners.get(workspaceId) ?? new Set<() => void>()
  listeners.set(workspaceId, subs)
  subs.add(listener)
  return () => {
    subs.delete(listener)
    if (subs.size === 0) {
      listeners.delete(workspaceId)
    }
  }
}

const createId = (prefix: string): string => `${prefix}-${createNonSecureContextUuid()}`

export function addCommentThread(workspaceId: string, input: AddThreadInput): CommentThread | null {
  const body = input.body.trim()
  if (!workspaceId || !body) {
    return null
  }
  const now = Date.now()
  let created: CommentThread | null = null
  updateState(
    workspaceId,
    (prev) => {
      const number = prev.threads.reduce((max, thread) => Math.max(max, thread.number), 0) + 1
      created = {
        id: createId('thread'),
        workspaceId,
        pageUrl: input.pageUrl,
        number,
        anchor: input.anchor,
        status: 'anchored',
        body,
        author: input.author.trim() || 'You',
        resolved: false,
        replies: [],
        createdAt: now,
        updatedAt: now
      }
      return { threads: [...prev.threads, created], activeThreadId: created.id }
    },
    true
  )
  return created
}

function mapThreadById(
  workspaceId: string,
  threadId: string,
  transform: (thread: CommentThread, now: number) => CommentThread
): void {
  const now = Date.now()
  updateState(
    workspaceId,
    (prev) =>
      prev.threads.some((thread) => thread.id === threadId)
        ? {
            ...prev,
            threads: prev.threads.map((thread) =>
              thread.id === threadId ? transform(thread, now) : thread
            )
          }
        : prev,
    true
  )
}

export function addCommentReply(
  workspaceId: string,
  threadId: string,
  body: string,
  author: string
): void {
  const trimmed = body.trim()
  if (!trimmed) {
    return
  }
  mapThreadById(workspaceId, threadId, (thread, now) => ({
    ...thread,
    updatedAt: now,
    replies: [
      ...thread.replies,
      { id: createId('reply'), author: author.trim() || 'You', body: trimmed, createdAt: now }
    ]
  }))
}

export function toggleCommentThreadResolved(workspaceId: string, threadId: string): void {
  mapThreadById(workspaceId, threadId, (thread, now) => ({
    ...thread,
    resolved: !thread.resolved,
    updatedAt: now
  }))
}

export function deleteCommentThread(workspaceId: string, threadId: string): void {
  updateState(
    workspaceId,
    (prev) => {
      const threads = prev.threads.filter((thread) => thread.id !== threadId)
      if (threads.length === prev.threads.length && prev.activeThreadId !== threadId) {
        return prev
      }
      return {
        threads,
        activeThreadId: prev.activeThreadId === threadId ? null : prev.activeThreadId
      }
    },
    true
  )
}

export function selectCommentThread(workspaceId: string, threadId: string | null): void {
  updateState(
    workspaceId,
    (prev) => (prev.activeThreadId === threadId ? prev : { ...prev, activeThreadId: threadId }),
    false
  )
}

export function useStudioComments(workspaceId: string): {
  threads: CommentThread[]
  activeThreadId: string | null
  addThread: (input: AddThreadInput) => CommentThread | null
  addReply: (threadId: string, body: string, author: string) => void
  toggleResolved: (threadId: string) => void
  deleteThread: (threadId: string) => void
  selectThread: (threadId: string | null) => void
} {
  const subscribeWorkspace = useCallback(
    (listener: () => void) => subscribe(workspaceId, listener),
    [workspaceId]
  )
  const snapshot = useSyncExternalStore(
    subscribeWorkspace,
    () => getState(workspaceId),
    () => EMPTY_SNAPSHOT
  )
  const actions = useMemo(
    () => ({
      addThread: (input: AddThreadInput) => addCommentThread(workspaceId, input),
      addReply: (threadId: string, body: string, author: string) =>
        addCommentReply(workspaceId, threadId, body, author),
      toggleResolved: (threadId: string) => toggleCommentThreadResolved(workspaceId, threadId),
      deleteThread: (threadId: string) => deleteCommentThread(workspaceId, threadId),
      selectThread: (threadId: string | null) => selectCommentThread(workspaceId, threadId)
    }),
    [workspaceId]
  )
  return { threads: snapshot.threads, activeThreadId: snapshot.activeThreadId, ...actions }
}
