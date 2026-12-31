import { appStoreActions } from '@/store/actions'
import { withNativeChatCitations } from './native-chat-cite-serialize'
import {
  nativeChatCitationsCustody,
  readNativeChatCitations,
  restoreNativeChatCitations,
  settleNativeChatCitations,
  useActiveNativeChatComposerScope,
  useNativeChatCitations
} from './native-chat-cite-store'
import type { NativeChatCitation } from './native-chat-cite-types'

export type CapturedCitationSend = {
  readonly citations: readonly NativeChatCitation[]
  readonly text: string
  readonly settle: () => boolean
  readonly restore: () => void
}

/** Open the right-hand Tasks | Artifacts drawer so the user can pick items to cite (Cmd+.). */
export function openTasksArtifactsCiteDrawer(): void {
  appStoreActions.setRightSidebarTab('tasks-artifacts')
  appStoreActions.setRightSidebarOpen(true)
}

/** Register active composer scope and expose citation count + Cmd+. drawer opener. */
export function useNativeChatComposerCitations(
  scopeKey: string,
  enabled: boolean
): { citationCount: number; onOpenCiteDrawer: (() => void) | undefined } {
  useActiveNativeChatComposerScope(scopeKey, enabled)
  const citationCount = useNativeChatCitations(scopeKey).length
  return {
    citationCount,
    onOpenCiteDrawer: enabled ? openTasksArtifactsCiteDrawer : undefined
  }
}

/** True when the composer carries typed text, attached images, or Cite chips. */
export function hasComposerDraftOrCitations(
  draft: string,
  imageCount: number,
  scopeKey: string
): boolean {
  return draft.trim() !== '' || imageCount > 0 || readNativeChatCitations(scopeKey).length > 0
}

/** Capture active citations for a message send, returning the serialized text plus stateful settle/restore hooks. */
export function captureNativeChatCitationSend(
  scopeKey: string,
  text: string,
  carriesCitations: boolean
): CapturedCitationSend {
  const citations = carriesCitations ? readNativeChatCitations(scopeKey) : []
  if (citations.length === 0) {
    return {
      citations: [],
      text,
      settle: () => false,
      restore: () => undefined
    }
  }
  const ids = citations.map((item) => item.id)
  let takenAt: number | undefined
  return {
    citations,
    text: withNativeChatCitations(text, citations),
    settle: () => {
      if (settleNativeChatCitations(scopeKey, ids)) {
        takenAt = nativeChatCitationsCustody(scopeKey)
        return true
      }
      return false
    },
    restore: () => {
      if (takenAt !== undefined) {
        restoreNativeChatCitations(scopeKey, citations, takenAt)
      }
    }
  }
}
