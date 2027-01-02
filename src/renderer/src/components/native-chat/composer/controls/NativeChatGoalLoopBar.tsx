import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Goal, Pause, Play, Terminal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { structuredAgentSessionIdOfDraftScope } from '../../drafts/native-chat-draft-scope'
import type { GoalLoopState } from '../../../../../../shared/native-chat/goal-loop-types'

export function NativeChatGoalLoopBar({
  draftScopeKey,
  docked,
  className
}: {
  draftScopeKey: string
  docked: boolean
  className?: string
}): React.JSX.Element | null {
  const sessionId = docked ? structuredAgentSessionIdOfDraftScope(draftScopeKey) : null
  const t = useTranslate()
  const [state, setState] = useState<GoalLoopState | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const goalLoopApi = window.api?.nativeChat?.goalLoop
    if (!sessionId || !goalLoopApi) {
      setState(null)
      return
    }
    let active = true
    void goalLoopApi
      .get(sessionId)
      .then((current) => {
        if (active) {
          setState(current)
        }
      })
      .catch(() => {
        if (active) {
          setState(null)
        }
      })
    const unsubscribe = goalLoopApi.onChanged((event) => {
      if (event.sessionId === sessionId) {
        setState(event.state)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [sessionId])

  if (!sessionId || !state) {
    return null
  }

  const goalLoopApi = window.api?.nativeChat?.goalLoop
  const handlePause = (): void => {
    if (!goalLoopApi || busy) {
      return
    }
    setBusy(true)
    void goalLoopApi.pause(sessionId).finally(() => setBusy(false))
  }
  const handleResume = (): void => {
    if (!goalLoopApi || busy) {
      return
    }
    setBusy(true)
    void goalLoopApi.resume(sessionId, { triggerFollowUp: true }).finally(() => setBusy(false))
  }
  const handleClear = (): void => {
    if (!goalLoopApi || busy) {
      return
    }
    setBusy(true)
    void goalLoopApi.clear(sessionId).finally(() => setBusy(false))
  }

  const statusLabel =
    state.status === 'active'
      ? t('components.native-chat.goalLoop.statusActive', 'Goal')
      : state.status === 'paused'
        ? t('components.native-chat.goalLoop.statusPaused', 'Paused')
        : state.status === 'completed'
          ? t('components.native-chat.goalLoop.statusCompleted', 'Goal met')
          : t('components.native-chat.goalLoop.statusCapped', 'Pass limit')

  const StatusIcon =
    state.status === 'completed' ? CheckCircle2 : state.status === 'capped' ? AlertCircle : Goal

  const passCounter = t(
    'components.native-chat.goalLoop.passCounter',
    'Pass {{current}} of {{max}}',
    {
      current: state.iteration,
      max: state.maxIterations
    }
  )

  const verifyStatusLabel =
    state.lastVerify?.status === 'running'
      ? t('components.native-chat.goalLoop.verifyRunning', 'Verifying…')
      : state.lastVerify?.status === 'passed'
        ? t('components.native-chat.goalLoop.verifyPassed', 'Passed')
        : state.lastVerify?.status === 'failed'
          ? state.lastVerify.exitCode !== null
            ? t('components.native-chat.goalLoop.verifyFailedExit', 'Failed (exit {{code}})', {
                code: state.lastVerify.exitCode
              })
            : t('components.native-chat.goalLoop.verifyFailed', 'Failed')
          : null

  return (
    <div
      role="status"
      aria-live="polite"
      data-native-chat-goal-loop-bar={state.status}
      className={cn(
        'flex flex-wrap items-center gap-2 rounded-xl border border-chat-composer-border bg-muted px-2.5 py-1 text-xs text-muted-foreground',
        className
      )}
    >
      <StatusIcon
        aria-hidden="true"
        className={cn(
          'size-3.5 shrink-0',
          state.status === 'completed'
            ? 'text-foreground'
            : state.status === 'capped'
              ? 'text-chat-warning'
              : 'text-foreground'
        )}
      />
      <span className="shrink-0 font-semibold text-foreground">{statusLabel}</span>
      <span className="min-w-0 flex-1 truncate text-foreground" title={state.criteria}>
        {state.criteria}
      </span>
      {state.verifyCommand ? (
        <span
          data-native-chat-goal-loop-verify={state.lastVerify?.status ?? 'idle'}
          title={state.lastVerify?.outputExcerpt ?? state.verifyCommand}
          className={cn(
            'inline-flex max-w-56 shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-3xs font-medium',
            state.lastVerify?.status === 'failed'
              ? 'border-destructive/30 bg-destructive/10 text-destructive'
              : state.lastVerify?.status === 'passed'
                ? 'border-border bg-background/80 text-foreground'
                : 'border-border bg-background/70 text-muted-foreground'
          )}
        >
          {state.lastVerify?.status === 'running' ? (
            <LoadingSpinner className="size-2.5" />
          ) : state.lastVerify?.status === 'passed' ? (
            <CheckCircle2 aria-hidden="true" className="size-2.5 shrink-0" />
          ) : state.lastVerify?.status === 'failed' ? (
            <AlertCircle aria-hidden="true" className="size-2.5 shrink-0" />
          ) : (
            <Terminal aria-hidden="true" className="size-2.5 shrink-0" />
          )}
          <code className="truncate font-mono">{state.verifyCommand}</code>
          {verifyStatusLabel ? (
            <span className="shrink-0 font-sans">· {verifyStatusLabel}</span>
          ) : null}
        </span>
      ) : null}
      <span className="shrink-0 rounded-full border border-border bg-background/70 px-1.5 py-0.5 text-3xs font-medium tabular-nums text-muted-foreground">
        {passCounter}
      </span>
      <div className="flex shrink-0 items-center gap-0.5">
        {state.status === 'active' ? (
          <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={handlePause}>
            <Pause className="size-3" />
            <span>{t('components.native-chat.goalLoop.pause', 'Pause')}</span>
          </Button>
        ) : state.status === 'paused' ? (
          <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={handleResume}>
            <Play className="size-3" />
            <span>{t('components.native-chat.goalLoop.resume', 'Resume')}</span>
          </Button>
        ) : null}
        <Button type="button" variant="ghost-muted" size="xs" disabled={busy} onClick={handleClear}>
          <X className="size-3" />
          <span>{t('components.native-chat.goalLoop.clear', 'Clear')}</span>
        </Button>
      </div>
    </div>
  )
}
