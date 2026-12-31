import { lazy, Suspense, useState, type RefObject } from 'react'
import { TriangleAlert, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import {
  pageErrorPrompt,
  type PageError
} from '../../../../../shared/browser/page-error/page-error'
import { PageSourceLink } from '../page-source/PageSourceLink'
import { usePageError } from './use-page-error'

const ReviewNotesSendMenuContent = lazy(async () => {
  const module = await import('@/components/editor/review-note-delivery/ReviewNotesSendMenuContent')
  return { default: module.ReviewNotesSendMenuContent }
})

/** Says a page is broken where you are looking at it, and hands the error to an agent. */
export function PageErrorNotice({
  webviewRef,
  url,
  worktreeId,
  enabled
}: {
  webviewRef: RefObject<Electron.WebviewTag | null>
  url: string
  worktreeId: string
  enabled: boolean
}): React.JSX.Element | null {
  const error = usePageError(webviewRef, url, enabled)
  const groupId = useAppStoreEntry('activeGroupIdByWorktree', worktreeId)
  const [hidden, setHidden] = useState<string | null>(null)
  const key = error && `${error.location}\n${error.message}`
  if (!error || key === hidden) {
    return null
  }
  const hide = (): void => setHidden(key)
  return (
    <PageErrorNoticeView
      error={error}
      worktreeId={worktreeId}
      onDismiss={hide}
      menu={
        <Suspense fallback={null}>
          <ReviewNotesSendMenuContent
            worktreeId={worktreeId}
            groupId={groupId ?? worktreeId}
            prompt={pageErrorPrompt(error, url)}
            promptDelivery="submit-after-ready"
            launchSource="notes_send"
            onPromptDelivered={hide}
          />
        </Suspense>
      }
    />
  )
}

export function PageErrorNoticeView({
  error,
  worktreeId,
  menu,
  onDismiss
}: {
  error: PageError
  worktreeId: string
  menu: React.ReactNode
  onDismiss: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <section
      role="status"
      className="absolute inset-x-3 bottom-3 z-30 mx-auto flex max-w-xl items-center gap-3 rounded-lg border border-border bg-popover py-2 pr-2 pl-3 text-popover-foreground shadow-md"
    >
      <TriangleAlert className="size-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium" title={error.message}>
          {error.message || error.title}
        </p>
        {error.location ? (
          <PageSourceLink source={error.location} worktreeId={worktreeId} />
        ) : (
          <p className="truncate text-2xs text-muted-foreground">{error.title}</p>
        )}
      </div>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="xs">{t('browser.pageError.fix', 'Fix this')}</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="min-w-[180px]">
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={t('browser.pageError.dismiss', 'Dismiss')}
        onClick={onDismiss}
      >
        <X className="size-3.5" />
      </Button>
    </section>
  )
}
