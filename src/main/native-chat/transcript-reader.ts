import type {
  NativeChatMessage,
  NativeChatTurnLifecycle
} from '../../shared/native-chat/native-chat-types'

export type ReadTranscriptResult =
  | {
      messages: NativeChatMessage[]
      lifecycle?: NativeChatTurnLifecycle
      sourceEmpty?: boolean
      forkTipItemIds?: string[]
    }
  // notFound is retryable: the agent may not have flushed its transcript yet.
  | { error: string; notFound?: true }
