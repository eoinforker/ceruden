import { useEffect, useSyncExternalStore } from 'react'
import { readWebTeamInviteRole } from '@/web/pairing/web-team-invite-session'
import type { NativeChatCitation } from './native-chat-cite-types'

/** Fallback scope when a citation is added before a specific composer registers as active. */
export const NATIVE_CHAT_GLOBAL_CITE_SCOPE = '__active__'

/** Maximum citations held in one composer scope at a time. */
export const NATIVE_CHAT_CITATIONS_MAX = 12

const EMPTY_CITATIONS: readonly NativeChatCitation[] = Object.freeze([])

const citationsByScope = new Map<string, readonly NativeChatCitation[]>()
const mergedSnapshotCache = new Map<string, readonly NativeChatCitation[]>()
const listenersByScope = new Map<string, Set<() => void>>()
const custodyByScope = new Map<string, number>()

let activeComposerScopeKey: string | null = null

function bumpCustody(scopeKey: string): void {
  custodyByScope.set(scopeKey, (custodyByScope.get(scopeKey) ?? 0) + 1)
}

function invalidateMergedCache(scopeKey: string): void {
  if (scopeKey === NATIVE_CHAT_GLOBAL_CITE_SCOPE) {
    mergedSnapshotCache.clear()
    return
  }
  mergedSnapshotCache.delete(scopeKey)
}

function notifyScope(scopeKey: string): void {
  invalidateMergedCache(scopeKey)
  if (scopeKey === NATIVE_CHAT_GLOBAL_CITE_SCOPE) {
    for (const listeners of listenersByScope.values()) {
      for (const listener of listeners) {
        listener()
      }
    }
    return
  }
  const listeners = listenersByScope.get(scopeKey)
  if (!listeners) {
    return
  }
  for (const listener of listeners) {
    listener()
  }
}

export function nativeChatCitationsCustody(scopeKey: string): number {
  return (
    (custodyByScope.get(scopeKey) ?? 0) + (custodyByScope.get(NATIVE_CHAT_GLOBAL_CITE_SCOPE) ?? 0)
  )
}

export function registerActiveNativeChatComposerScope(scopeKey: string | null): void {
  activeComposerScopeKey = scopeKey
}

export function getActiveNativeChatComposerScope(): string | null {
  return activeComposerScopeKey
}

/** Keeps the currently mounted composer registered as the default target for drawer/gallery Cite actions. */
export function useActiveNativeChatComposerScope(scopeKey: string, enabled = true): void {
  useEffect(() => {
    if (!enabled) {
      return
    }
    activeComposerScopeKey = scopeKey
    return () => {
      if (activeComposerScopeKey === scopeKey) {
        activeComposerScopeKey = null
      }
    }
  }, [enabled, scopeKey])
}

/** Read the referentially stable merged citation list for a composer scope. */
export function readNativeChatCitations(scopeKey: string): readonly NativeChatCitation[] {
  const cached = mergedSnapshotCache.get(scopeKey)
  if (cached) {
    return cached
  }
  const scoped = citationsByScope.get(scopeKey)
  const global =
    scopeKey === NATIVE_CHAT_GLOBAL_CITE_SCOPE
      ? undefined
      : citationsByScope.get(NATIVE_CHAT_GLOBAL_CITE_SCOPE)
  if (!scoped?.length && !global?.length) {
    return EMPTY_CITATIONS
  }
  if (!global?.length) {
    const result = scoped ?? EMPTY_CITATIONS
    mergedSnapshotCache.set(scopeKey, result)
    return result
  }
  if (!scoped?.length) {
    mergedSnapshotCache.set(scopeKey, global)
    return global
  }
  const seen = new Set<string>()
  const merged: NativeChatCitation[] = []
  for (const item of [...scoped, ...global]) {
    if (!seen.has(item.id)) {
      seen.add(item.id)
      merged.push(item)
    }
  }
  const frozen = Object.freeze(merged)
  mergedSnapshotCache.set(scopeKey, frozen)
  return frozen
}

/** Insert or refresh a citation chip in the target (or active) composer scope. Blocked for read-only viewer invites. */
export function addNativeChatCitation(citation: NativeChatCitation, scopeKey?: string): boolean {
  if (readWebTeamInviteRole() === 'viewer') {
    return false
  }
  const title = citation.title.trim()
  if (!title) {
    return false
  }
  const normalized: NativeChatCitation = { ...citation, title }
  const targetScope = scopeKey ?? activeComposerScopeKey ?? NATIVE_CHAT_GLOBAL_CITE_SCOPE
  const current = citationsByScope.get(targetScope) ?? EMPTY_CITATIONS
  const withoutExisting = current.filter((item) => item.id !== normalized.id)
  const next = Object.freeze([...withoutExisting, normalized].slice(-NATIVE_CHAT_CITATIONS_MAX))
  citationsByScope.set(targetScope, next)
  bumpCustody(targetScope)
  notifyScope(targetScope)
  return true
}

/** Remove one citation chip from both the given scope and the fallback active scope. */
export function removeNativeChatCitation(scopeKey: string, citationId: string): boolean {
  let removed = false
  for (const target of [scopeKey, NATIVE_CHAT_GLOBAL_CITE_SCOPE]) {
    const current = citationsByScope.get(target)
    if (!current?.some((item) => item.id === citationId)) {
      continue
    }
    removed = true
    const next = current.filter((item) => item.id !== citationId)
    if (next.length === 0) {
      citationsByScope.delete(target)
    } else {
      citationsByScope.set(target, Object.freeze(next))
    }
    bumpCustody(target)
    notifyScope(target)
  }
  return removed
}

/** Clear all citation chips for a composer scope. */
export function clearNativeChatCitations(scopeKey: string): void {
  for (const target of [scopeKey, NATIVE_CHAT_GLOBAL_CITE_SCOPE]) {
    if (!citationsByScope.has(target)) {
      continue
    }
    citationsByScope.delete(target)
    bumpCustody(target)
    notifyScope(target)
  }
}

/** Consume the exact citations captured by a send; leaves any newer citations added during flight intact. */
export function settleNativeChatCitations(
  scopeKey: string,
  capturedIds: readonly string[]
): boolean {
  if (capturedIds.length === 0) {
    return false
  }
  const idSet = new Set(capturedIds)
  let settled = false
  for (const target of [scopeKey, NATIVE_CHAT_GLOBAL_CITE_SCOPE]) {
    const current = citationsByScope.get(target)
    if (!current?.some((item) => idSet.has(item.id))) {
      continue
    }
    settled = true
    const remaining = current.filter((item) => !idSet.has(item.id))
    if (remaining.length === 0) {
      citationsByScope.delete(target)
    } else {
      citationsByScope.set(target, Object.freeze(remaining))
    }
    bumpCustody(target)
    notifyScope(target)
  }
  return settled
}

/** Put back citations a failed/refused send consumed, unless the user changed citations since `takenAt`. */
export function restoreNativeChatCitations(
  scopeKey: string,
  citations: readonly NativeChatCitation[],
  takenAt: number
): boolean {
  if (citations.length === 0 || nativeChatCitationsCustody(scopeKey) !== takenAt) {
    return false
  }
  const current = citationsByScope.get(scopeKey) ?? EMPTY_CITATIONS
  const existingIds = new Set(current.map((item) => item.id))
  const merged = Object.freeze(
    [...citations.filter((item) => !existingIds.has(item.id)), ...current].slice(
      -NATIVE_CHAT_CITATIONS_MAX
    )
  )
  citationsByScope.set(scopeKey, merged)
  bumpCustody(scopeKey)
  notifyScope(scopeKey)
  return true
}

function subscribeScope(scopeKey: string, listener: () => void): () => void {
  let set = listenersByScope.get(scopeKey)
  if (!set) {
    set = new Set()
    listenersByScope.set(scopeKey, set)
  }
  set.add(listener)
  return () => {
    set.delete(listener)
    if (set.size === 0) {
      listenersByScope.delete(scopeKey)
    }
  }
}

export function useNativeChatCitations(scopeKey: string): readonly NativeChatCitation[] {
  return useSyncExternalStore(
    (listener) => subscribeScope(scopeKey, listener),
    () => readNativeChatCitations(scopeKey),
    () => EMPTY_CITATIONS
  )
}

/** True for Cmd+. on macOS or Ctrl+. elsewhere (without Shift or Alt). */
export function isCiteShortcutEvent(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>
): boolean {
  return event.key === '.' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
}

export function resetNativeChatCitationsForTests(): void {
  citationsByScope.clear()
  mergedSnapshotCache.clear()
  custodyByScope.clear()
  activeComposerScopeKey = null
  for (const listeners of listenersByScope.values()) {
    for (const listener of listeners) {
      listener()
    }
  }
}
