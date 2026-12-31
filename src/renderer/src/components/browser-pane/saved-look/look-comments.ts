import { createContext, useContext, useSyncExternalStore } from 'react'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { LookComment } from '../../../../../shared/browser/saved-look/look-prompts'

const NONE: readonly LookComment[] = []
const byFile = new Map<string, readonly LookComment[]>()
const listeners = new Set<() => void>()

function setComments(fileId: string, comments: readonly LookComment[]): void {
  if (comments.length > 0) {
    byFile.set(fileId, comments)
  } else {
    byFile.delete(fileId)
  }
  for (const listener of listeners) {
    listener()
  }
}

const commentsOf = (fileId: string): readonly LookComment[] => byFile.get(fileId) ?? NONE

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export type LookComments = {
  comments: readonly LookComment[]
  add: (comment: Omit<LookComment, 'id'>) => void
  remove: (ids: readonly string[]) => void
}

/** Unsent comments on one look; they outlast the tab being hidden, not the app being closed. */
export function useLookComments(fileId: string): LookComments {
  const comments = useSyncExternalStore(subscribe, () => commentsOf(fileId))
  return {
    comments,
    add: (comment) =>
      setComments(fileId, [
        ...commentsOf(fileId),
        { ...comment, id: createNonSecureContextUuid() }
      ]),
    remove: (ids) =>
      setComments(
        fileId,
        commentsOf(fileId).filter(({ id }) => !ids.includes(id))
      )
  }
}

export const LookCommentsContext = createContext<LookComments>({
  comments: NONE,
  add: () => {},
  remove: () => {}
})

export const useBoardComments = (): LookComments => useContext(LookCommentsContext)
