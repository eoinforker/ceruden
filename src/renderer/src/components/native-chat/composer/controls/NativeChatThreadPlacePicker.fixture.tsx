import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { STARTER_WORKSPACE_NAME } from '../../../../../../shared/folder-workspaces/starter-workspace'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../../shared/worktree/types'
import { getDefaultSettings } from '../../../../../../shared/ceruden-profiles/constants'
import { useAppStore } from '@/store'
import { nativeChatAppearanceStyle } from '../../appearance/native-chat-appearance-style'
import { NativeChatComposerField } from '../editor/NativeChatComposerField'
import { NativeChatComposerDetails } from './NativeChatComposerDetails'

const NAMES = ['Home', 'acme-web', 'field-guide', 'a-project-with-quite-a-long-name'] as const
const noop = () => {}
const ime = { isComposing: () => false, ownsKeyDown: () => false, reset: noop, setComposing: noop }

function project(name: string): Repo {
  return {
    id: name,
    path: `/preview/${name}`,
    displayName: name,
    badgeColor: '',
    addedAt: 1,
    kind: name === 'Home' ? 'folder' : 'git',
    executionHostId: 'local',
    ...(name === 'Home' ? { repoIcon: { type: 'lucide', name: 'House' } } : {})
  }
}

function workspace(name: string): Worktree {
  return {
    id: `${name}::/preview/${name}`,
    repoId: name,
    hostId: 'local',
    path: `/preview/${name}`,
    displayName: name === 'Home' ? STARTER_WORKSPACE_NAME : name,
    branch: name === 'Home' ? '' : 'refs/heads/main',
    head: '',
    isBare: false,
    isMainWorktree: true,
    comment: '',
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    isArchived: false,
    isUnread: false,
    isPinned: false,
    sortOrder: 0,
    lastActivityAt: 1
  }
}

function UnstartedComposer({ place }: { place: string }): React.JSX.Element {
  return (
    <div
      data-native-chat-root=""
      className="native-chat-appearance flex h-96 flex-col justify-end bg-chat-canvas"
      style={nativeChatAppearanceStyle({})}
    >
      <NativeChatComposerField
        draftScopeKey="fixture:thread-place"
        textareaRef={{ current: null }}
        draft="Plan a week of dinners"
        disabled={false}
        hasPty
        canSend
        autocomplete={{ mode: 'none' }}
        mentionFiles={{ files: [], loading: false, failed: false }}
        activeSuggestion={0}
        notices={[]}
        imageAttachments={[]}
        sendButtonDisabled={false}
        isWorking={false}
        hasDraft
        attachDisabled={false}
        dictationDisabled={false}
        isDictating={false}
        isDictationHoldMode={false}
        imeEnterGesture={ime}
        onDraftChange={noop}
        onTextareaSelect={noop}
        onKeyDown={noop}
        onImeSettled={noop}
        onPaste={noop}
        pickerListboxId="fixture-thread-place-picker"
        onChoosePickerItem={noop}
        onRetrySkills={noop}
        onChooseMentionFile={noop}
        onRemoveImageAttachment={noop}
        onAttach={noop}
        onDictationToggle={noop}
        onDictationHoldStart={noop}
        onDictationHoldEnd={noop}
        onSend={noop}
        sessionOptionsSurface={null}
        sessionOptionsSnapshot={[]}
        workspaceFooter={
          <NativeChatComposerDetails
            terminalTabId="thread-place-tab"
            structuredTransport={{
              worktreeId: workspace(place).id,
              runtimeEnvironmentId: null,
              sessionId: 'thread-place-session',
              unstartedAgent: 'claude',
              optionSnapshot: []
            }}
          />
        }
      />
    </div>
  )
}

function placeFixture(
  width: number,
  place: (typeof NAMES)[number],
  { open = false, details = false } = {}
) {
  return defineFixture({
    width,
    store: {
      repos: NAMES.map(project),
      worktreesByRepo: Object.fromEntries(NAMES.map((name) => [name, [workspace(name)]]))
    },
    setup: () => {
      useAppStore.setState((state) => ({
        settings: {
          ...getDefaultSettings('/home/fixture'),
          ...state.settings,
          machineName: 'Studio Mac',
          nativeChatComposerDetails: details
        }
      }))
    },
    render: () => <UnstartedComposer place={place} />,
    interact: async (frame) => {
      if (open) {
        frame.querySelector<HTMLButtonElement>('[aria-label^="Project for this thread"]')?.click()
        await new Promise((resolve) => setTimeout(resolve, 300))
      }
    }
  })
}

export const noProject320 = placeFixture(320, 'Home')
export const noProject390 = placeFixture(390, 'Home')
export const noProject720 = placeFixture(720, 'Home')
export const longName320 = placeFixture(320, 'a-project-with-quite-a-long-name')
export const withDetails320 = placeFixture(320, 'acme-web', { details: true })
export const withDetails720 = placeFixture(720, 'acme-web', { details: true })
export const open320 = placeFixture(320, 'Home', { open: true })
export const open720 = placeFixture(720, 'acme-web', { open: true })
