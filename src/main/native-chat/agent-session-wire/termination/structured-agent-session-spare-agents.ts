import { DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES } from '../../../../shared/native-chat/settings/native-chat-idle-stop'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'

export const SPARE_AGENT_IDLE_MS = 60_000
/** Someone moving between a couple of chats finds their agents still running. */
const KEPT_READY = 2

type SpareAgentReads = {
  sessions: Iterable<readonly [string, { child?: { phase: string } | null }]> & {
    lastActivityAt: (sessionId: string) => number | undefined
  }
  now: () => number
  viewed?: (sessionId: string) => boolean
  mayWakeItself?: (sessionId: string) => boolean
  hasOpenDispatch: (sessionId: string) => boolean
  childWorkOpen: (sessionId: string) => boolean
}
type IdleWindow = (sessionId: string) => number | null

/** Idle agents beyond the newest few, whose chats nobody has open; the next message starts one again. */
export function spareAgents(reads: SpareAgentReads, idleWindow: IdleWindow): string[] {
  const idle: { id: string; at: number }[] = []
  for (const [id, { child }] of reads.sessions) {
    const window = idleWindow(id)
    if (
      child &&
      child.phase !== 'starting' &&
      // A longer window, or Never, is someone asking for their agents to stay.
      window !== null &&
      window <= DEFAULT_NATIVE_CHAT_IDLE_STOP_MINUTES * 60_000 &&
      !reads.viewed?.(id) &&
      !reads.mayWakeItself?.(id) &&
      !reads.childWorkOpen(id) &&
      !reads.hasOpenDispatch(id)
    ) {
      idle.push({ id, at: reads.sessions.lastActivityAt(id) ?? reads.now() })
    }
  }
  return idle
    .sort((a, b) => b.at - a.at)
    .slice(KEPT_READY)
    .filter(({ at }) => reads.now() - at >= SPARE_AGENT_IDLE_MS)
    .map(({ id }) => id)
}

/** Each idle agent holds its own process, so only the newest few wait in memory for a reply. */
export class StructuredAgentSessionSpareAgentStop {
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(
    private readonly reads: SpareAgentReads & {
      isDisposed: () => boolean
      logger: StructuredAgentSessionLogger
    },
    private readonly sweep: {
      idleWindow: IdleWindow
      /** Asks for the window again right before stopping; null leaves the agent running. */
      stop: (sessionId: string, window: () => number | null) => Promise<void>
    }
  ) {}

  /** Runs once after chat activity, and again only while more agents than we keep are running. */
  watch = (): void => {
    if (this.timer || this.reads.isDisposed()) {
      return
    }
    this.timer = setTimeout(() => {
      this.timer = null
      void this.stopSpare().finally(() => {
        if ([...this.reads.sessions].filter(([, { child }]) => child).length > KEPT_READY) {
          this.watch()
        }
      })
    }, SPARE_AGENT_IDLE_MS)
    this.timer.unref?.()
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  private async stopSpare(): Promise<void> {
    if (this.reads.isDisposed()) {
      return
    }
    const spare = (): string[] => spareAgents(this.reads, this.sweep.idleWindow)
    await Promise.all(
      spare().map((id) =>
        this.sweep
          .stop(id, () => (spare().includes(id) ? SPARE_AGENT_IDLE_MS : null))
          .catch((error: unknown) =>
            this.reads.logger.warn('stopping a spare idle agent failed', {
              scope: 'idle-sweep',
              sessionId: id,
              error
            })
          )
      )
    )
  }
}
