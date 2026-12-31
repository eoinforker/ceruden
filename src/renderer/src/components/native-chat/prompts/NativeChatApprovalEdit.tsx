import { useTranslate } from '@/i18n/use-translate'
import type { EditApprovalDetail } from '../../../../../shared/agent-session/requests/prompts/agent-session-approval-edit-detail'
import { NativeChatDiffView } from '../tools/diffs/NativeChatDiffView'

/** The change a write or edit asks to make: its whole path, then its lines. */
export function NativeChatApprovalEdit({ edit }: { edit: EditApprovalDetail }): React.JSX.Element {
  const t = useTranslate()
  return (
    <div data-native-chat-approval-detail="true" className="space-y-1.5">
      <p className="break-all font-mono text-chat-code">{edit.path}</p>
      {edit.lines.length > 0 ? <NativeChatDiffView lines={edit.lines} /> : null}
      {edit.cut ? (
        <p>
          {t(
            'components.native-chat.approval.editCut',
            'This change is too long to show in full here.'
          )}
        </p>
      ) : null}
    </div>
  )
}
