import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type Dispatch,
  type RefObject,
  type SetStateAction
} from 'react'
import { useLatestHandler } from '@/lib/use-latest-handler'
import {
  writeNativeChatComposerText,
  type NativeChatComposerInput
} from '../editor/native-chat-composer-input'
import { redactPastedSecrets } from '../pasted-secret-guard'
import { promptStashStore, shouldOfferPromptStash } from '../prompt-stash'
import {
  clearNativeChatPastedSecrets,
  useNativeChatPastedSecrets
} from './native-chat-pasted-secret-state'
import type { NativeChatPromptStashView } from './NativeChatPromptStashPill'
import type { NativeChatSecretGuardView } from './NativeChatSecretGuardBanner'

export type NativeChatComposerPowerUxView = {
  readonly secretGuard: NativeChatSecretGuardView | null
  readonly promptStash: NativeChatPromptStashView | null
  readonly hasActiveNotices: boolean
}

/** Wires pasted-secret redaction banner, per-worktree prompt stash, and dock-sibling notice attr. */
export function useNativeChatComposerPowerUx(args: {
  root: RefObject<HTMLDivElement | null>
  baseHasNotices: boolean
  draftScopeKey: string
  stashScopeKey: string
  draft: string
  disabled: boolean
  stashEnabled: boolean
  textareaRef: RefObject<NativeChatComposerInput | null>
  isComposing: () => boolean
  setDraft: (value: string) => void
  setCaret: Dispatch<SetStateAction<number>>
}): NativeChatComposerPowerUxView {
  const {
    root,
    baseHasNotices,
    draftScopeKey,
    stashScopeKey,
    draft,
    disabled,
    stashEnabled,
    textareaRef,
    isComposing,
    setDraft,
    setCaret
  } = args

  const secretKinds = useNativeChatPastedSecrets(draftScopeKey)
  const heldDraftRef = useRef(false)

  useEffect(() => {
    heldDraftRef.current = false
    return () => {
      clearNativeChatPastedSecrets(draftScopeKey)
    }
  }, [draftScopeKey])

  useEffect(() => {
    if (draft !== '') {
      heldDraftRef.current = true
    } else if (heldDraftRef.current) {
      heldDraftRef.current = false
      clearNativeChatPastedSecrets(draftScopeKey)
    }
  }, [draft, draftScopeKey])

  const hasActiveNotices = baseHasNotices || secretKinds.length > 0
  useLayoutEffect(() => {
    const sibling = root.current?.parentElement
    if (sibling?.hasAttribute('data-native-chat-composer-dock-sibling')) {
      sibling.toggleAttribute('data-composer-has-notices', hasActiveNotices)
    }
  }, [hasActiveNotices, root])

  const applyDraftValue = useCallback(
    (next: string) => {
      const textarea = textareaRef.current
      const nextCaret = next.length
      setDraft(next)
      if (textarea && !isComposing()) {
        writeNativeChatComposerText(textarea, next, nextCaret)
      }
      setCaret(nextCaret)
      textarea?.focus()
    },
    [isComposing, setCaret, setDraft, textareaRef]
  )

  const onRedact = useLatestHandler(() => {
    const currentText = textareaRef.current?.value ?? draft
    const redacted = redactPastedSecrets(currentText)
    if (redacted.redactedCount > 0) {
      applyDraftValue(redacted.text)
    } else {
      textareaRef.current?.focus()
    }
    clearNativeChatPastedSecrets(draftScopeKey)
  })

  const onKeep = useLatestHandler(() => {
    clearNativeChatPastedSecrets(draftScopeKey)
    textareaRef.current?.focus()
  })

  const stashSnapshot = useSyncExternalStore(promptStashStore.subscribe, () =>
    promptStashStore.getSnapshot(stashScopeKey)
  )
  const stashedEntries = stashEnabled ? stashSnapshot.entries : []
  const stashedCount = stashedEntries.length
  const stashedPreview = stashedCount > 0 ? stashedEntries[stashedCount - 1].text : null
  const canStash = stashEnabled && shouldOfferPromptStash(draft)

  const onStash = useLatestHandler(() => {
    const currentText = textareaRef.current?.value ?? draft
    if (!promptStashStore.stash(stashScopeKey, currentText)) {
      return
    }
    clearNativeChatPastedSecrets(draftScopeKey)
    applyDraftValue('')
  })

  const onRestore = useLatestHandler(() => {
    const currentText = textareaRef.current?.value ?? draft
    const popped = promptStashStore.pop(stashScopeKey)
    if (!popped) {
      return
    }
    if (currentText.trim().length > 0 && currentText !== popped.text) {
      promptStashStore.stash(stashScopeKey, currentText)
    }
    applyDraftValue(popped.text)
  })

  const secretGuard = useMemo<NativeChatSecretGuardView | null>(
    () => (secretKinds.length > 0 ? { kinds: secretKinds, onRedact, onKeep } : null),
    [onKeep, onRedact, secretKinds]
  )
  const promptStash = useMemo<NativeChatPromptStashView | null>(
    () =>
      canStash || stashedCount > 0
        ? { canStash, stashedCount, stashedPreview, disabled, onStash, onRestore }
        : null,
    [canStash, disabled, onRestore, onStash, stashedCount, stashedPreview]
  )

  return { secretGuard, promptStash, hasActiveNotices }
}
