// Compact runtime hooks delegating bot-background-run and bot-memory-tidy-up-draft to Ceruden governance.
import type { Delivery } from '../external-conversations/external-conversation-types'
import type { BotRunSend, BotTurnEnd, BotTurnWatch } from './bot-run-turn-watch'
import {
  acquireGovernedBackgroundRunSlot,
  evaluateBackgroundRunCompletionQuiet,
  evaluateMemoryTidyGovernance,
  resolveBackgroundRunLimitMs,
  shouldRunMemoryTidy
} from './ceruden-bot-governance'
import type {
  BackgroundQuietEvaluationResult,
  BackgroundRunGovernanceOptions,
  TidyUpDraftGovernanceOptions
} from './ceruden-bot-governance-types'

export type BackgroundGovernanceHandle = {
  limitMs: number
  acquire: (isStopped: () => boolean) => Promise<void>
  release: () => void
  onEnded: (ended: BotTurnEnd | 'timed_out') => void
  quietOutcome: () => BackgroundQuietEvaluationResult | null
}

/** Encapsulates slot acquisition, turn-timeout resolution, and quiet evaluation for a background run. */
export function createBackgroundGovernanceHandle(
  defaultMs: number,
  governance?: BackgroundRunGovernanceOptions
): BackgroundGovernanceHandle {
  const limitMs = resolveBackgroundRunLimitMs(defaultMs, governance?.turnTimeoutMinutes)
  let releaseSlot: (() => void) | null = null
  let quietResult: BackgroundQuietEvaluationResult | null = null
  const release = (): void => {
    const fn = releaseSlot
    releaseSlot = null
    fn?.()
  }
  return {
    limitMs,
    acquire: async (isStopped) => {
      const fn = await acquireGovernedBackgroundRunSlot(governance)
      if (isStopped()) {
        fn()
        throw new Error('background_run_over')
      }
      releaseSlot = fn
    },
    release,
    onEnded: (ended) => {
      if (ended === 'timed_out') {
        release()
      }
      const reply =
        ended !== 'timed_out' && 'outcome' in ended && ended.outcome === 'success'
          ? ended.message
          : undefined
      quietResult = evaluateBackgroundRunCompletionQuiet(governance, reply)
    },
    quietOutcome: () => quietResult
  }
}

export function runWithinGovernedLimit(
  watch: {
    awakeFor: () => number
    limit: <T>(promise: Promise<T>, ms: number) => Promise<T | 'timed_out'>
  },
  run: {
    setup: () => Promise<BotTurnWatch>
    start: () => Promise<BotRunSend>
    stopTurn: () => Promise<Delivery>
  },
  ms: number,
  governance?: BackgroundRunGovernanceOptions
): {
  ended: Promise<BotTurnEnd | 'timed_out'>
  timedOut: () => boolean
  turnEnd: () => Promise<BotTurnEnd>
  quietOutcome?: () => BackgroundQuietEvaluationResult | null
  dispose: () => void
} {
  const gov = createBackgroundGovernanceHandle(ms, governance)
  let timedOut = false
  let disposed = false
  let turns: BotTurnWatch | null = null
  let turnEnd: Promise<BotTurnEnd> | null = null
  const ready = run.setup().then((watching) => {
    if (disposed) {
      watching.dispose()
      throw new Error('background_run_over')
    }
    return (turns = watching)
  })
  const sent = ready.then(async (watching) => {
    await gov.acquire(() => disposed || timedOut)
    return { watching, send: await run.start() }
  })
  sent
    .then(
      () => (timedOut ? run.stopTurn() : undefined),
      () => undefined
    )
    .catch((error: unknown) => console.warn('[bots] could not stop a late background run', error))
  const started = sent.then(({ watching, send }) => (turnEnd = watching.next(send)))
  started.finally(gov.release).catch(() => undefined)
  return {
    ended: watch.limit(started, gov.limitMs).then((ended) => {
      timedOut ||= ended === 'timed_out'
      gov.onEnded(ended)
      return ended
    }),
    timedOut: () => timedOut || watch.awakeFor() >= gov.limitMs,
    turnEnd: () => turnEnd ?? started,
    quietOutcome: gov.quietOutcome,
    dispose: () => {
      disposed = true
      gov.release()
      turns?.dispose()
    }
  }
}

/** Runs optional threshold & corroboration checks for bot-memory tidy-up drafts. */
export function evaluateTidyDraftGovernance(
  before: string,
  governance?: TidyUpDraftGovernanceOptions
): { refused?: string; pendingTexts: ReadonlySet<string> | null } {
  const bytes = Buffer.byteLength(before, 'utf8')
  if (governance?.enforceTidyThreshold && !shouldRunMemoryTidy(bytes, governance.tidyOptions)) {
    return { refused: 'Memory file is below tidy-up threshold.', pendingTexts: null }
  }
  if (!governance?.statements) {
    return { pendingTexts: null }
  }
  const { corroboration } = evaluateMemoryTidyGovernance({
    currentBytes: bytes,
    statements: governance.statements,
    tidyOptions: governance.tidyOptions,
    corroborationOptions: governance.corroborationOptions
  })
  return { pendingTexts: new Set(corroboration.pending.map((p) => p.text.trim())) }
}
