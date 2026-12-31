// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setWebTeamInviteSession } from '@/web/pairing/web-team-invite-session'
import { NativeChatQuestionOption } from '../../prompts/NativeChatQuestionOption'
import { NativeChatCiteStrip } from './NativeChatCiteStrip'
import { captureNativeChatCitationSend } from './native-chat-cite-send'
import {
  formatNativeChatCitationBlock,
  formatNativeChatCitationChipLabel,
  withNativeChatCitations
} from './native-chat-cite-serialize'
import {
  addNativeChatCitation,
  isCiteShortcutEvent,
  readNativeChatCitations,
  registerActiveNativeChatComposerScope,
  removeNativeChatCitation,
  resetNativeChatCitationsForTests
} from './native-chat-cite-store'

const VIEWER_SESSION = {
  botId: 'bot-1',
  role: 'viewer' as const,
  memberId: 'mem-1',
  inviteId: 'inv-1',
  displayName: 'Alex Viewer'
}

const COLLABORATOR_SESSION = {
  botId: 'bot-1',
  role: 'collaborator' as const,
  memberId: 'mem-2',
  inviteId: 'inv-2',
  displayName: 'Sam Collaborator'
}

beforeEach(() => {
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

afterEach(() => {
  cleanup()
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

describe('native-chat Cite chips store, serialization & UI', () => {
  it('inserts, deduplicates, removes, and clears citation chips above the composer', () => {
    registerActiveNativeChatComposerScope('pane-1')
    const onDone = vi.fn()
    render(<NativeChatCiteStrip scopeKey="pane-1" onDone={onDone} />)

    expect(screen.queryByRole('group', { name: 'Cited context' })).toBeNull()

    act(() => {
      addNativeChatCitation({
        id: 'artifact:launch-checklist',
        kind: 'artifact',
        title: 'Launch checklist',
        subtitle: 'HTML',
        url: 'https://ceruden.app/a/launch-checklist'
      })
      addNativeChatCitation({
        id: 'task:fix-sync-banner',
        kind: 'task',
        title: 'Fix sync banner',
        status: 'Needs You'
      })
      // Re-adding the same id updates in place without duplicating.
      addNativeChatCitation({
        id: 'artifact:launch-checklist',
        kind: 'artifact',
        title: 'Launch checklist',
        subtitle: 'HTML',
        url: 'https://ceruden.app/a/launch-checklist'
      })
    })

    expect(readNativeChatCitations('pane-1')).toHaveLength(2)
    expect(screen.getByText('Artifact: Launch checklist')).toBeTruthy()
    expect(screen.getByText('Task: Fix sync banner')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Remove Task: Fix sync banner' }))
    expect(readNativeChatCitations('pane-1')).toHaveLength(1)
    expect(screen.queryByText('Task: Fix sync banner')).toBeNull()
    expect(onDone).toHaveBeenCalledTimes(1)

    act(() => {
      addNativeChatCitation({
        id: 'option:1:Calm light',
        kind: 'option',
        title: 'Calm light'
      })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(readNativeChatCitations('pane-1')).toHaveLength(0)
    expect(screen.queryByRole('group', { name: 'Cited context' })).toBeNull()
  })

  it('serializes cited items as structured context blocks prepended on send and restores on failure', () => {
    addNativeChatCitation(
      {
        id: 'artifact:launch-checklist',
        kind: 'artifact',
        title: 'Launch checklist',
        subtitle: 'HTML',
        url: 'https://ceruden.app/a/launch-checklist'
      },
      'pane-2'
    )
    addNativeChatCitation(
      {
        id: 'task:fix-sync-banner',
        kind: 'task',
        title: 'Fix sync banner',
        status: 'Needs You',
        subtitle: 'Ceruden Web',
        excerpt: 'Waiting on token refresh check'
      },
      'pane-2'
    )

    const captured = captureNativeChatCitationSend('pane-2', 'Please ship this next.', true)
    expect(captured.citations).toHaveLength(2)
    expect(captured.text).toBe(
      [
        '[Cited context]',
        '- Artifact: Launch checklist (HTML) <https://ceruden.app/a/launch-checklist>',
        '- Task: Fix sync banner [Needs You] (Ceruden Web) — Waiting on token refresh check',
        '[/Cited context]',
        '',
        'Please ship this next.'
      ].join('\n')
    )

    expect(captured.settle()).toBe(true)
    expect(readNativeChatCitations('pane-2')).toHaveLength(0)

    // Restores when send fails and no newer citation changed custody.
    captured.restore()
    expect(readNativeChatCitations('pane-2')).toHaveLength(2)

    // If user adds a new citation while a later send is in flight, restore does not clobber their change.
    const second = captureNativeChatCitationSend('pane-2', 'Retry', true)
    expect(second.settle()).toBe(true)
    addNativeChatCitation({ id: 'task:new-item', kind: 'task', title: 'New item' }, 'pane-2')
    second.restore()
    expect(readNativeChatCitations('pane-2').map((item) => item.id)).toEqual(['task:new-item'])
  })

  it('formats labels and handles empty citation lists cleanly', () => {
    expect(formatNativeChatCitationBlock([])).toBe('')
    expect(withNativeChatCitations('Hello', [])).toBe('Hello')
    expect(formatNativeChatCitationChipLabel({ kind: 'option', title: '  Keep  existing  ' })).toBe(
      'Option: Keep existing'
    )
    expect(
      isCiteShortcutEvent({
        key: '.',
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false
      })
    ).toBe(true)
    expect(
      isCiteShortcutEvent({
        key: '.',
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: true
      })
    ).toBe(false)
  })

  it('cites review options via button and Cmd+. and hides Cite in viewer read-only sessions', () => {
    registerActiveNativeChatComposerScope('pane-opt')
    const { container, rerender } = render(
      <>
        <NativeChatQuestionOption
          badge="1"
          label="Use calm light theme (Recommended)"
          description="Soft frosted sidebar with crisp white canvas"
          selected={false}
          disabled={false}
          onSelect={vi.fn()}
          onEnter={vi.fn()}
        />
        <NativeChatCiteStrip scopeKey="pane-opt" />
      </>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cite option 1' }))
    expect(screen.getByText('Option: Use calm light theme')).toBeTruthy()

    act(() => {
      removeNativeChatCitation('pane-opt', 'option:1:Use calm light theme')
    })
    expect(screen.queryByText('Option: Use calm light theme')).toBeNull()

    // Cmd+. on focused option row cites it directly.
    const optionButton = container.querySelector('[data-native-chat-question-option]')
    expect(optionButton).toBeTruthy()
    fireEvent.keyDown(optionButton!, {
      key: '.',
      metaKey: true
    })
    expect(screen.getByText('Option: Use calm light theme')).toBeTruthy()

    // Viewer read-only invite session hides Cite buttons, hides Cite strip, and blocks new citations.
    setWebTeamInviteSession(VIEWER_SESSION)
    rerender(
      <>
        <NativeChatQuestionOption
          badge="1"
          label="Use calm light theme (Recommended)"
          description="Soft frosted sidebar with crisp white canvas"
          selected={false}
          disabled={false}
          onSelect={vi.fn()}
          onEnter={vi.fn()}
        />
        <NativeChatCiteStrip scopeKey="pane-opt" />
      </>
    )

    expect(screen.queryByRole('button', { name: /Cite option/ })).toBeNull()
    expect(screen.queryByRole('group', { name: 'Cited context' })).toBeNull()
    expect(
      addNativeChatCitation({ id: 'task:blocked', kind: 'task', title: 'Blocked' }, 'pane-opt')
    ).toBe(false)

    // Collaborator invite session retains Cite controls.
    setWebTeamInviteSession(COLLABORATOR_SESSION)
    rerender(
      <>
        <NativeChatQuestionOption
          badge="1"
          label="Use calm light theme (Recommended)"
          description="Soft frosted sidebar with crisp white canvas"
          selected={false}
          disabled={false}
          onSelect={vi.fn()}
          onEnter={vi.fn()}
        />
        <NativeChatCiteStrip scopeKey="pane-opt" />
      </>
    )
    expect(screen.getByRole('button', { name: 'Cite option 1' })).toBeTruthy()
  })
})
