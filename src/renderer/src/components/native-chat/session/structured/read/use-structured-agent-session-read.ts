import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useNativeChatPaneLifetimeEffect } from '../../../pane/ownership/native-chat-pane-lifetime'
import {
  hasNativeChatViewMemoryPrefix,
  NativeChatViewTabContext
} from '../../../pane/ownership/native-chat-view-memory'
import { subscribeRuntimeHostContactRegained } from '@/runtime/hosts/connections/runtime-host-contact-regained'
import {
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { notifyStructuredAttentionView } from '@/attention/agent-subject-read-actions'
import { structuredAttentionReadObservation } from '../../attention/structured-attention-read-observation'
import type { RuntimeClientTarget } from '../../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { getSpeculativeStructuredAgentSessionReadOwner } from './structured-agent-session-read-owner'
import { nativeChatShowsPromptSuggestions } from '../../../../../../../shared/native-chat/settings/native-chat-appearance-settings'
import type { StructuredAgentSessionReadSnapshot } from './structured-agent-session-read-owner-contract'
import { rowsBesideStreamedText } from '../../../../../../../shared/agent-session/view/structured-agent-session-streamed-text-rows'

function isStreamedTextOnlySnapshotUpdate(
  previous: StructuredAgentSessionReadSnapshot,
  next: StructuredAgentSessionReadSnapshot
): boolean {
  if (previous === next) {
    return false
  }
  const prevState = previous.state
  const nextState = next.state
  return (
    previous.current === next.current &&
    previous.loadingOlder === next.loadingOlder &&
    previous.olderHistoryGeneration === next.olderHistoryGeneration &&
    previous.initialHistoryAutoLoad === next.initialHistoryAutoLoad &&
    previous.providerSession === next.providerSession &&
    prevState.epoch === nextState.epoch &&
    prevState.status === nextState.status &&
    prevState.working === nextState.working &&
    prevState.latestTurn === nextState.latestTurn &&
    prevState.submissions === nextState.submissions &&
    prevState.queuedMessages === nextState.queuedMessages &&
    prevState.queuePause === nextState.queuePause &&
    prevState.nextQueuedMessageId === nextState.nextQueuedMessageId &&
    prevState.currentRequests === nextState.currentRequests &&
    prevState.actionablePromptIds === nextState.actionablePromptIds &&
    prevState.backgroundTasks === nextState.backgroundTasks &&
    prevState.activity === nextState.activity &&
    prevState.promptSuggestion === nextState.promptSuggestion &&
    prevState.liveContextUsage === nextState.liveContextUsage &&
    prevState.subagentRoster === nextState.subagentRoster &&
    prevState.fence === nextState.fence &&
    prevState.readRefusal === nextState.readRefusal &&
    prevState.commands === nextState.commands &&
    prevState.hasOlder === nextState.hasOlder &&
    prevState.unloadedTurnRevisions === nextState.unloadedTurnRevisions &&
    nextState.items !== prevState.items &&
    rowsBesideStreamedText(nextState.items) === rowsBesideStreamedText(prevState.items)
  )
}

function useReadOwnerSnapshot(
  sessionId: string,
  target: RuntimeClientTarget,
  isVisible: boolean
): {
  owner: ReturnType<typeof getSpeculativeStructuredAgentSessionReadOwner>
  snapshot: StructuredAgentSessionReadSnapshot
} {
  const owner = useMemo(
    () => getSpeculativeStructuredAgentSessionReadOwner(sessionId, target),
    [sessionId, target]
  )
  useNativeChatPaneLifetimeEffect(useCallback(() => owner.retain(), [owner]))
  const [entry, setEntry] = useState<{
    owner: typeof owner
    snapshot: StructuredAgentSessionReadSnapshot
  }>(() => ({ owner, snapshot: owner.getSnapshot() }))
  // Keep synchronous first-frame reads on owner swaps so warm snapshots paint immediately.
  const snapshot = entry.owner === owner ? entry.snapshot : owner.getSnapshot()
  const latestRef = useRef<{
    owner: typeof owner
    snapshot: StructuredAgentSessionReadSnapshot
  }>({ owner, snapshot })
  useLayoutEffect(() => {
    const current = owner.getSnapshot()
    latestRef.current = { owner, snapshot: current }
    setEntry((previous) =>
      previous.owner === owner && previous.snapshot === current
        ? previous
        : { owner, snapshot: current }
    )
    return owner.subscribe(() => {
      const next = owner.getSnapshot()
      const previous = latestRef.current
      if (previous.owner === owner && previous.snapshot === next) {
        return
      }
      const streamedTextOnly =
        previous.owner === owner && isStreamedTextOnlySnapshotUpdate(previous.snapshot, next)
      if (streamedTextOnly && !isVisible) {
        return
      }
      latestRef.current = { owner, snapshot: next }
      const commit = (): void =>
        setEntry((curr) =>
          curr.owner === owner && curr.snapshot === next ? curr : { owner, snapshot: next }
        )
      // Yield steady streaming text updates so React 19 prioritizes synchronous composer keystrokes.
      if (streamedTextOnly) {
        startTransition(commit)
      } else {
        commit()
      }
    })
  }, [isVisible, owner])
  return { owner, snapshot }
}

export function useStructuredAgentSessionRead(args: {
  sessionId: string
  target: RuntimeClientTarget
  isVisible?: boolean
  isViewed?: boolean
  /** Draws reply and reasoning text (a transcript), so a shown window takes live text. */
  showsReplyText?: boolean
}) {
  const { sessionId, target, isVisible = true, showsReplyText = false } = args
  const { owner, snapshot } = useReadOwnerSnapshot(sessionId, target, isVisible)
  const tab = useContext(NativeChatViewTabContext)
  const isViewed = args.isViewed ?? isVisible
  const environmentId = target.kind === 'environment' ? target.environmentId : null
  const observationKey = structuredAttentionReadObservation(snapshot.state)
  const lastView = useRef<{ owner: typeof owner; observationKey: string } | null>(null)
  // Read at start; a change re-runs the read so the host learns whether this reader shows them.
  const showsPromptSuggestions = useAppStoreKey('settings', (settings) =>
    nativeChatShowsPromptSuggestions(settings)
  )

  useEffect(() => {
    if (isVisible) {
      return owner.activate({
        getState: useAppStore.getState,
        showsReplyText,
        hasReadingPosition: tab
          ? () => hasNativeChatViewMemoryPrefix(tab, 'reading-position:')
          : undefined,
        subscribeRetryNow: (retry) =>
          environmentId ? subscribeRuntimeHostContactRegained(environmentId, retry) : () => {}
      })
    }
    return undefined
  }, [isVisible, owner, environmentId, showsPromptSuggestions, showsReplyText, tab])
  useEffect(() => {
    const observedCursor = snapshot.state.cursor
    if (!isViewed) {
      lastView.current = null
      return
    }
    if (
      !observedCursor ||
      (lastView.current?.owner === owner && lastView.current.observationKey === observationKey)
    ) {
      return
    }
    lastView.current = { owner, observationKey }
    notifyStructuredAttentionView({
      sessionId,
      target,
      observedCursor: { ...observedCursor },
      observationKey
    })
  }, [isViewed, observationKey, owner, sessionId, snapshot.state.cursor, target])

  return {
    state: snapshot.state,
    readCurrent: snapshot.current,
    loadingOlder: snapshot.loadingOlder,
    olderHistoryGeneration: snapshot.olderHistoryGeneration,
    initialHistoryAutoLoad: snapshot.initialHistoryAutoLoad,
    loadOlder: owner.loadOlder,
    retainHistory: owner.retainHistory,
    trimHistory: owner.trimHistory,
    providerSession: snapshot.providerSession
  }
}
