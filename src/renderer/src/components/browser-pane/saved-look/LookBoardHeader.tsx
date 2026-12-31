import { Suspense, useState } from 'react'
import { ChevronDown, FolderInput } from 'lucide-react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { SendNotesButton } from '@/components/editor/review-note-delivery/SendNotesButton'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStoreEntry } from '@/store/use-app-store-keys'
import type { LookVersion } from '../../../../../shared/browser/saved-look/look-file'
import {
  formatLookCommentsPrompt,
  formatUseLookPrompt
} from '../../../../../shared/browser/saved-look/look-prompts'
import { preventAgentSendTargetOutsideDismiss } from '../annotate/delivery/prevent-agent-send-target-outside-dismiss'
import { useBoardComments } from './look-comments'
import { LookCommentButton } from './LookCommentButton'
import type { LookDocument } from './use-look-document'

const AgentMenu = lazy(() =>
  import('@/components/editor/review-note-delivery/ReviewNotesSendMenuContent').then((module) => ({
    default: module.ReviewNotesSendMenuContent
  }))
)

function versionMaker(t: Translate, by: LookVersion['by']): string {
  switch (by) {
    case 'page':
      return t('browser.savedLook.byPage', 'From the page')
    case 'you':
      return t('browser.savedLook.byYou', 'Your edits')
    case 'agent':
      return t('browser.savedLook.byAgent', 'From an agent')
  }
}

export function LookBoardHeader({
  document,
  path,
  worktreeId
}: {
  document: LookDocument
  path: string
  worktreeId: string
}): React.JSX.Element {
  const t = useTranslate()
  const { look, shown, isNewest, show, edit, saveNow } = document
  const { comments, remove } = useBoardComments()
  const groupId = useAppStoreEntry('activeGroupIdByWorktree', worktreeId) ?? worktreeId
  const [openMenu, setOpenMenu] = useState<'comments' | 'project' | null>(null)
  const numberOf = (version: LookVersion): string =>
    t('browser.savedLook.version', 'Version {{number}}', {
      number: look.versions.indexOf(version) + 1
    })
  const menuFor = (menu: 'comments' | 'project') => ({
    modal: false,
    open: openMenu === menu,
    onOpenChange: (open: boolean): void => {
      // The agent reads the file, so what is on the board has to be in it first.
      saveNow()
      setOpenMenu(open ? menu : null)
    }
  })
  const contentProps = {
    align: 'end',
    className: 'min-w-[180px]',
    onInteractOutside: preventAgentSendTargetOutsideDismiss,
    onPointerDownOutside: preventAgentSendTargetOutsideDismiss
  } as const
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border py-1.5 pr-3 pl-6">
      <h2 className="truncate text-sm font-medium" title={look.from}>
        {look.name}
      </h2>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="xs" variant="ghost-muted">
            {numberOf(shown)} · {versionMaker(t, shown.by)}
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-80 w-72">
          <DropdownMenuRadioGroup value={shown.id} onValueChange={show}>
            {look.versions.toReversed().map((version) => (
              <DropdownMenuRadioItem key={version.id} value={version.id}>
                <span className="flex min-w-0 flex-col">
                  <span>
                    {numberOf(version)} · {versionMaker(t, version.by)}
                  </span>
                  {version.note ? (
                    <span className="line-clamp-2 text-2xs text-muted-foreground">
                      {version.note}
                    </span>
                  ) : null}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {isNewest ? null : (
        <Button size="xs" variant="outline" onClick={() => edit({})}>
          {t('browser.savedLook.goBack', 'Go back to this version')}
        </Button>
      )}
      <div className="ml-auto flex items-center gap-1.5">
        <LookCommentButton part={null} label={t('browser.savedLook.whole', 'The whole look')} />
        <DropdownMenu {...menuFor('project')}>
          <DropdownMenuTrigger asChild>
            <Button size="xs" variant="outline">
              <FolderInput />
              {t('browser.savedLook.use', 'Use in this project')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent {...contentProps}>
            <Suspense fallback={null}>
              <AgentMenu
                worktreeId={worktreeId}
                groupId={groupId}
                prompt={formatUseLookPrompt(path, shown.id)}
              />
            </Suspense>
          </DropdownMenuContent>
        </DropdownMenu>
        {comments.length > 0 ? (
          <DropdownMenu {...menuFor('comments')}>
            <DropdownMenuTrigger asChild>
              <SendNotesButton count={comments.length} noun="comments" size="sm" />
            </DropdownMenuTrigger>
            <DropdownMenuContent {...contentProps}>
              <Suspense fallback={null}>
                <AgentMenu
                  worktreeId={worktreeId}
                  groupId={groupId}
                  prompt={formatLookCommentsPrompt(path, look, comments, shown.id)}
                  onPromptDelivered={() => remove(comments.map(({ id }) => id))}
                />
              </Suspense>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </header>
  )
}
