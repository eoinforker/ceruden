import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { basename } from '@/lib/path'
import type {
  CommandQueueView,
  QueuedCommand
} from '../../../../../../shared/command-queue/command-queue'

function CommandRow({
  command,
  now,
  onStop
}: {
  command: QueuedCommand
  now: number
  onStop: (id: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const running = command.startedAt !== undefined
  const minutes = Math.max(0, Math.floor((now - (command.startedAt ?? command.queuedAt)) / 60_000))
  const since = running
    ? minutes === 0
      ? t('commandQueue.runningNow', 'Running')
      : t('commandQueue.running', 'Running {{count}} min', { count: minutes })
    : minutes === 0
      ? t('commandQueue.waitingNow', 'Waiting')
      : t('commandQueue.waiting', 'Waiting {{count}} min', { count: minutes })
  const stop = running
    ? t('commandQueue.stop', 'Stop')
    : t('commandQueue.takeOut', 'Take out of the queue')
  return (
    <li className="group/command flex min-h-7 items-center gap-2 rounded-md pr-0.5 pl-2 hover:bg-accent focus-within:bg-accent">
      <span
        className={
          running
            ? 'min-w-0 truncate font-mono text-xs'
            : 'min-w-0 truncate font-mono text-xs text-muted-foreground'
        }
        title={command.command}
      >
        {command.command}
      </span>
      <span
        className="mr-auto max-w-[30%] shrink-0 truncate text-[11px] text-muted-foreground"
        title={command.folder}
      >
        {basename(command.folder)}
      </span>
      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{since}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={stop}
            onClick={() => onStop(command.id)}
          >
            <X />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{stop}</TooltipContent>
      </Tooltip>
    </li>
  )
}

/** Heavy commands from every chat on this computer, in the order they run. Nothing while it is empty. */
export function CommandQueueList({
  view: { running, waiting, atOnce },
  now,
  onStop
}: {
  view: CommandQueueView
  now: number
  onStop: (id: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (running.length + waiting.length === 0) {
    return null
  }
  return (
    <section className="shrink-0 border-b border-border/50 px-1 py-1.5">
      <div className="flex items-baseline justify-between gap-2 px-2 pb-0.5 text-[11px] text-muted-foreground">
        <h3 className="font-medium">{t('commandQueue.title', 'Command queue')}</h3>
        <span>{t('commandQueue.atOnce', 'Up to {{count}} at once', { count: atOnce })}</span>
      </div>
      <ul className="max-h-36 overflow-y-auto scrollbar-sleek">
        {[...running, ...waiting].map((command) => (
          <CommandRow key={command.id} command={command} now={now} onStop={onStop} />
        ))}
      </ul>
    </section>
  )
}
