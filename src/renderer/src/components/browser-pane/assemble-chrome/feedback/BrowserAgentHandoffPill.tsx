import { CornerUpRight, Hand } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  handBackBrowserPageControl,
  takeBrowserPageControl,
  useBrowserAgentControlState
} from '../../agent-cursor/browser-agent-activity-state'

export function BrowserAgentHandoffPill({
  browserPageId,
  isActive = true,
  onTakeControl
}: {
  browserPageId: string
  isActive?: boolean
  onTakeControl?: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const controlState = useBrowserAgentControlState(browserPageId)

  if (!isActive || controlState === 'idle') {
    return null
  }

  const isUserControlling = controlState === 'user'

  const handleClick = (): void => {
    if (isUserControlling) {
      handBackBrowserPageControl(browserPageId)
      return
    }
    takeBrowserPageControl(browserPageId)
    onTakeControl?.()
  }

  return (
    <div
      role="region"
      aria-live="polite"
      aria-label={t('browser.agentHandoff.regionLabel', 'Browser agent control')}
      data-slot="browser-agent-handoff-pill"
      data-testid="browser-agent-handoff-pill"
      data-control-state={controlState}
      className="pointer-events-auto absolute bottom-3 left-1/2 z-30 -translate-x-1/2"
    >
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'inline-flex h-8 items-center gap-2 rounded-full border px-3.5 text-xs font-medium shadow-floating transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          isUserControlling
            ? 'border-theme-accent/35 bg-theme-accent-fill text-theme-accent-foreground hover:bg-theme-accent-fill-hover'
            : 'border-border bg-popover/95 text-popover-foreground backdrop-blur-sm hover:bg-accent hover:text-accent-foreground'
        )}
      >
        {isUserControlling ? (
          <>
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-current opacity-85"
            />
            <span className="whitespace-nowrap">
              {t(
                'browser.agentHandoff.controllingHandBack',
                'Controlling browser · Hand back to agent'
              )}
            </span>
            <CornerUpRight className="size-3.5 shrink-0" />
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 animate-pulse rounded-full bg-ai-action-accent motion-reduce:animate-none"
            />
            <Hand className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="whitespace-nowrap">
              {t('browser.agentHandoff.takeControl', 'Take control')}
            </span>
          </>
        )}
      </button>
    </div>
  )
}
