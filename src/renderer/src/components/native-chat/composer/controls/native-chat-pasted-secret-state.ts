import { useSyncExternalStore } from 'react'
import { detectPastedSecrets, type PastedSecretKind } from '../pasted-secret-guard'

const SHIFT_PASTE_BYPASS_TTL_MS = 600
const EMPTY_KINDS: readonly PastedSecretKind[] = []

const detectedByScope = new Map<string, readonly PastedSecretKind[]>()
const listeners = new Set<() => void>()
let shiftPasteBypassUntil = 0

function notify(): void {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** True for Cmd/Ctrl+Shift+V (plain-text / shift paste bypass chord). */
export function isShiftPasteBypassChord(event: {
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  code?: string
  key: string
}): boolean {
  if (!event.shiftKey || event.altKey || !(event.metaKey || event.ctrlKey)) {
    return false
  }
  return event.code === 'KeyV' || event.key.toLowerCase() === 'v'
}

/** Arm a short one-shot bypass when the user invokes Cmd/Ctrl+Shift+V. */
export function armNativeChatShiftPasteBypass(now = Date.now()): void {
  shiftPasteBypassUntil = now + SHIFT_PASTE_BYPASS_TTL_MS
}

/** Consume the pending Cmd/Ctrl+Shift+V bypass once for the matching paste event. */
export function consumeNativeChatShiftPasteBypass(now = Date.now()): boolean {
  if (shiftPasteBypassUntil > 0 && now <= shiftPasteBypassUntil) {
    shiftPasteBypassUntil = 0
    return true
  }
  shiftPasteBypassUntil = 0
  return false
}

/** Scan pasted text for high-confidence credentials and record only detected kinds for the scope. */
export function reportNativeChatPastedSecrets(
  scopeKey: string | undefined,
  pastedText: string,
  now = Date.now()
): readonly PastedSecretKind[] {
  if (!scopeKey || !pastedText) {
    return EMPTY_KINDS
  }
  if (consumeNativeChatShiftPasteBypass(now)) {
    return EMPTY_KINDS
  }
  const { kinds } = detectPastedSecrets(pastedText)
  if (kinds.length === 0) {
    return EMPTY_KINDS
  }
  const previous = detectedByScope.get(scopeKey) ?? EMPTY_KINDS
  const merged = [...previous]
  let changed = false
  for (const kind of kinds) {
    if (!merged.includes(kind)) {
      merged.push(kind)
      changed = true
    }
  }
  if (changed) {
    detectedByScope.set(scopeKey, merged)
    notify()
  }
  return detectedByScope.get(scopeKey) ?? EMPTY_KINDS
}

export function clearNativeChatPastedSecrets(scopeKey: string): void {
  if (detectedByScope.delete(scopeKey)) {
    notify()
  }
}

export function resetNativeChatPastedSecretsForTests(): void {
  shiftPasteBypassUntil = 0
  if (detectedByScope.size > 0) {
    detectedByScope.clear()
    notify()
  }
}

export function useNativeChatPastedSecrets(
  scopeKey: string | undefined
): readonly PastedSecretKind[] {
  return useSyncExternalStore(subscribe, () =>
    scopeKey ? (detectedByScope.get(scopeKey) ?? EMPTY_KINDS) : EMPTY_KINDS
  )
}
