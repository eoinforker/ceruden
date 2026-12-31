import { memo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { isFloatingWorkspaceId } from '../../../../../../shared/workspace/identity/floating-workspace-worktree'
import { toRuntimeExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { NativeChatStructuredComposerTransport } from '../submit/native-chat-structured-composer-transport'
import {
  FOOTER_BUTTON,
  FOOTER_ROW,
  FOOTER_TEXT,
  NativeChatComposerWorkspace
} from './NativeChatComposerWorkspace'
import type { NativeChatComposerWorkspaceTarget } from './native-chat-composer-workspace'
import { NativeChatThreadPlacePicker } from './NativeChatThreadPlacePicker'

type DetailsTransport = NativeChatComposerWorkspaceTarget &
  Pick<NativeChatStructuredComposerTransport, 'sessionId' | 'unstartedAgent' | 'optionSnapshot'>

function threadPlace(
  tabId: string,
  transport: DetailsTransport | undefined
): React.JSX.Element | null {
  const agent = transport?.unstartedAgent
  const worktreeId = transport?.worktreeId
  if (!agent || !worktreeId || isFloatingWorkspaceId(worktreeId)) {
    return null
  }
  return (
    <NativeChatThreadPlacePicker
      thread={{
        tabId,
        sessionId: transport.sessionId,
        agent,
        worktreeId,
        hostId: transport.runtimeEnvironmentId
          ? toRuntimeExecutionHostId(transport.runtimeEnvironmentId)
          : 'local',
        options: transport.optionSnapshot
      }}
      buttonClassName={FOOTER_BUTTON}
      textClassName={FOOTER_TEXT}
    />
  )
}

/** The row under the message box: where an unstarted thread goes, and the workspace details when turned on. */
export const NativeChatComposerDetails = memo(function NativeChatComposerDetails({
  structuredTransport,
  ...props
}: {
  terminalTabId: string
  structuredTransport?: DetailsTransport
  isWorking?: boolean
}): React.JSX.Element | null {
  const shown = useAppStoreKey(
    'settings',
    (settings) => settings?.nativeChatComposerDetails === true
  )
  const place = threadPlace(props.terminalTabId, structuredTransport)
  if (shown) {
    return (
      <NativeChatComposerWorkspace
        {...props}
        structuredTransport={structuredTransport}
        place={place}
      />
    )
  }
  return place ? <div className={FOOTER_ROW}>{place}</div> : null
})
