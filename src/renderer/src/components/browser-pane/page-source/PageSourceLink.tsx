import { FileCode } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { openPageSource } from './open-page-source'

/** The file behind something on the page; pressing it opens the code. */
export function PageSourceLink({
  source,
  worktreeId,
  className
}: {
  source: string
  worktreeId: string
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      title={t('browser.pageSource.open', 'Open {{file}}', { file: source })}
      className={cn(
        'flex max-w-full min-w-0 items-center gap-1 rounded-sm text-2xs text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring',
        className
      )}
      onClick={() => void openPageSource(worktreeId, source)}
    >
      <FileCode className="size-3 shrink-0" />
      <span className="truncate font-mono">{source.replace(/^(.+:\d+):\d+$/, '$1')}</span>
    </button>
  )
}
