import { Eye } from 'lucide-react'
import { forwardRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { NativeChatTextAttachmentScope } from '../media/text/NativeChatTextAttachments'
import { NativeChatComposerPane } from './NativeChatComposerPane'
import type {
  NativeChatComposerHandle,
  NativeChatComposerProps
} from './native-chat-composer-types'

export const NativeChatComposer = forwardRef<NativeChatComposerHandle, NativeChatComposerProps>(
  function NativeChatComposer(props, ref): React.JSX.Element {
    const t = useTranslate()
    const readOnly = useWebTeamInviteReadOnly()
    if (readOnly) {
      return (
        <div
          role="status"
          data-team-invite-readonly-composer="true"
          className="mx-auto flex w-full max-w-3xl items-center justify-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
        >
          <Eye className="size-3.5 shrink-0" aria-hidden />
          <span>
            {t(
              'web.teamInvite.readonlyComposer',
              'Viewing read-only — you cannot send messages or run commands.'
            )}
          </span>
        </div>
      )
    }
    return (
      <NativeChatTextAttachmentScope enabled draftScopeKey={props.draftScopeKey ?? props.paneKey}>
        <NativeChatComposerPane {...props} ref={ref} />
      </NativeChatTextAttachmentScope>
    )
  }
)
