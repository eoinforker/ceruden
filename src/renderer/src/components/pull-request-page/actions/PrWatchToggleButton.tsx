import { useCallback, useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { buildPrWatchKey, type PrWatchStatus } from '../../../../../shared/git/pr-watch-types'

export type PrWatchToggleProps = {
  worktreeId: string | null
  repoPath: string | null
  prNumber: number
  repoSlug?: string | null
  prUrl?: string | null
  compact?: boolean
  className?: string
}

export function PrWatchToggleButton({
  worktreeId,
  repoPath,
  prNumber,
  repoSlug = null,
  prUrl = null,
  compact = false,
  className
}: PrWatchToggleProps): React.JSX.Element {
  const t = useTranslate()
  const [status, setStatus] = useState<PrWatchStatus | null>(null)
  const [pending, setPending] = useState(false)

  const watchKey = worktreeId ? buildPrWatchKey(worktreeId, prNumber) : null

  useEffect(() => {
    const gh = window.api?.gh
    if (!worktreeId || !gh?.getPRWatchStatus) {
      setStatus(null)
      return
    }
    let mounted = true
    void gh
      .getPRWatchStatus({ worktreeId, prNumber })
      .then((current) => {
        if (mounted) {
          setStatus(current)
        }
      })
      .catch(() => {
        if (mounted) {
          setStatus(null)
        }
      })
    const unsubscribe = gh.onPRWatchEvent?.((event) => {
      if (event.watchKey === watchKey) {
        setStatus(event.status)
      }
    })
    return () => {
      mounted = false
      unsubscribe?.()
    }
  }, [prNumber, watchKey, worktreeId])

  const isWatching = status?.active === true
  const canToggle = Boolean(worktreeId && repoPath && window.api?.gh?.startPRWatch)

  const handleToggle = useCallback((): void => {
    const gh = window.api?.gh
    if (!worktreeId || !repoPath || !gh || pending) {
      return
    }
    setPending(true)
    if (isWatching) {
      void gh
        .stopPRWatch?.({ worktreeId, prNumber })
        .then((next) => {
          setStatus(next)
          toast.message(
            t('components.prWatch.stoppedToast', 'Stopped watching PR #{{number}}', {
              number: prNumber
            })
          )
        })
        .catch(() => {
          toast.error(
            t('components.prWatch.stopFailed', 'Could not stop watching PR #{{number}}', {
              number: prNumber
            })
          )
        })
        .finally(() => setPending(false))
      return
    }
    void gh
      .startPRWatch?.({
        worktreeId,
        repoPath,
        prNumber,
        repoSlug,
        prUrl
      })
      .then((next) => {
        setStatus(next)
        toast.success(
          t(
            'components.prWatch.startedToast',
            'Watching PR #{{number}} for CI failures, reviews, and conflicts',
            { number: prNumber }
          )
        )
      })
      .catch(() => {
        toast.error(
          t('components.prWatch.startFailed', 'Could not start watching PR #{{number}}', {
            number: prNumber
          })
        )
      })
      .finally(() => setPending(false))
  }, [isWatching, pending, prNumber, prUrl, repoPath, repoSlug, t, worktreeId])

  const watchLabel = t('components.prWatch.watchLabel', 'Watch PR')
  const watchingLabel = t('components.prWatch.watchingLabel', 'Watching')
  const tooltipText = !canToggle
    ? t(
        'components.prWatch.attachWorkspaceHint',
        'Attach a workspace to watch this PR for CI failures, reviews, and conflicts'
      )
    : isWatching
      ? status && status.wakeCount > 0
        ? t(
            'components.prWatch.watchingWithWakesTooltip',
            'Watching PR #{{number}} ({{wakes}} of {{max}} agent wakes). Click to stop.',
            { number: prNumber, wakes: status.wakeCount, max: status.maxWakes }
          )
        : t(
            'components.prWatch.watchingTooltip',
            'Watching PR #{{number}} for new CI failures, review comments, and merge conflicts. Click to stop.',
            { number: prNumber }
          )
      : t(
          'components.prWatch.watchTooltip',
          'Watch PR #{{number}} and wake this workspace agent on new CI failures, review comments, or conflicts',
          { number: prNumber }
        )

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={isWatching ? 'secondary-pill' : 'outline'}
          size={compact ? 'xs' : 'toolbar'}
          disabled={!canToggle || pending}
          aria-pressed={isWatching}
          aria-label={isWatching ? watchingLabel : watchLabel}
          onClick={handleToggle}
          className={className}
        >
          {isWatching ? (
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-foreground animate-pulse motion-reduce:animate-none"
            />
          ) : (
            <Eye className="size-3.5 shrink-0" />
          )}
          <span className={compact ? undefined : '@max-lg:hidden'}>
            {isWatching ? watchingLabel : watchLabel}
          </span>
          {isWatching && status && status.wakeCount > 0 ? (
            <span className="rounded-full bg-background/80 px-1 text-3xs font-medium tabular-nums text-muted-foreground">
              {status.wakeCount}
            </span>
          ) : null}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={6}>
        {tooltipText}
      </TooltipContent>
    </Tooltip>
  )
}
