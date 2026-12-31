// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { promptStashStore } from '../prompt-stash'
import {
  armNativeChatShiftPasteBypass,
  clearNativeChatPastedSecrets,
  isShiftPasteBypassChord,
  reportNativeChatPastedSecrets,
  resetNativeChatPastedSecretsForTests
} from './native-chat-pasted-secret-state'
import { NativeChatPromptStashPill } from './NativeChatPromptStashPill'
import { NativeChatSecretGuardBanner } from './NativeChatSecretGuardBanner'
import { useNativeChatComposerPowerUx } from './use-native-chat-composer-power-ux'

const FAKE_GITHUB_TOKEN = `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'}`

afterEach(() => {
  cleanup()
  resetNativeChatPastedSecretsForTests()
  promptStashStore.clear()
})

describe('native-chat composer power UX', () => {
  it('honors one-shot Cmd/Ctrl+Shift+V bypass and flags normal pasted secrets', () => {
    expect(
      isShiftPasteBypassChord({
        metaKey: true,
        ctrlKey: false,
        shiftKey: true,
        altKey: false,
        code: 'KeyV',
        key: 'v'
      })
    ).toBe(true)
    expect(
      isShiftPasteBypassChord({
        metaKey: false,
        ctrlKey: true,
        shiftKey: false,
        altKey: false,
        code: 'KeyV',
        key: 'v'
      })
    ).toBe(false)

    armNativeChatShiftPasteBypass(1_000)
    expect(reportNativeChatPastedSecrets('scope-1', FAKE_GITHUB_TOKEN, 1_100)).toEqual([])
    expect(reportNativeChatPastedSecrets('scope-1', FAKE_GITHUB_TOKEN, 1_200)).toEqual([
      'GITHUB_TOKEN'
    ])
    clearNativeChatPastedSecrets('scope-1')
  })

  it('renders secret banner with Redact in draft and Keep anyway actions and nothing when empty', () => {
    const { container, rerender } = render(<NativeChatSecretGuardBanner guard={null} />)
    expect(container.innerHTML).toBe('')

    const onRedact = vi.fn()
    const onKeep = vi.fn()
    rerender(
      <NativeChatSecretGuardBanner
        guard={{ kinds: ['ANTHROPIC_API_KEY', 'GITHUB_TOKEN'], onRedact, onKeep }}
      />
    )
    expect(screen.getByText(/Anthropic API key, GitHub token/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Redact in draft' }))
    expect(onRedact).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Keep anyway' }))
    expect(onKeep).toHaveBeenCalledTimes(1)
  })

  it('renders prompt stash pill with zero bloat when empty and handles stash/restore clicks', () => {
    const onStash = vi.fn()
    const onRestore = vi.fn()
    const { container, rerender } = render(
      <TooltipProvider>
        <NativeChatPromptStashPill
          stash={{
            canStash: false,
            stashedCount: 0,
            stashedPreview: null,
            onStash,
            onRestore
          }}
        />
      </TooltipProvider>
    )
    expect(container.innerHTML).toBe('')

    rerender(
      <TooltipProvider>
        <NativeChatPromptStashPill
          stash={{
            canStash: true,
            stashedCount: 0,
            stashedPreview: null,
            onStash,
            onRestore
          }}
        />
      </TooltipProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Stash' }))
    expect(onStash).toHaveBeenCalledTimes(1)

    rerender(
      <TooltipProvider>
        <NativeChatPromptStashPill
          stash={{
            canStash: false,
            stashedCount: 1,
            stashedPreview: 'My parked prompt',
            onStash,
            onRestore
          }}
        />
      </TooltipProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Restore stash' }))
    expect(onRestore).toHaveBeenCalledTimes(1)
  })

  it('redacts secrets in draft and swaps stashed drafts without losing unsent text', () => {
    let draftValue = `Check token ${FAKE_GITHUB_TOKEN} please`
    const setDraft = vi.fn((next: string) => {
      draftValue = next
    })
    const setCaret = vi.fn()
    const root = { current: null }
    const textareaRef = { current: null }

    act(() => {
      reportNativeChatPastedSecrets('scope-a', FAKE_GITHUB_TOKEN)
    })

    const { result, rerender } = renderHook(
      ({ draft }) =>
        useNativeChatComposerPowerUx({
          root,
          baseHasNotices: false,
          draftScopeKey: 'scope-a',
          stashScopeKey: 'wt-1',
          draft,
          disabled: false,
          stashEnabled: true,
          textareaRef,
          isComposing: () => false,
          setDraft,
          setCaret
        }),
      { initialProps: { draft: draftValue } }
    )

    expect(result.current.secretGuard?.kinds).toEqual(['GITHUB_TOKEN'])
    act(() => {
      result.current.secretGuard?.onRedact()
    })
    expect(draftValue).toBe('Check token <REDACTED_GITHUB_TOKEN> please')
    expect(result.current.secretGuard).toBeNull()

    // Stash a long draft, type another draft, and restore (swapping current text into stash).
    const longDraft =
      'Please refactor the entire authentication middleware and add full test coverage.'
    draftValue = longDraft
    rerender({ draft: longDraft })
    expect(result.current.promptStash?.canStash).toBe(true)

    act(() => {
      result.current.promptStash?.onStash()
    })
    expect(draftValue).toBe('')
    rerender({ draft: '' })
    expect(result.current.promptStash?.stashedCount).toBe(1)

    draftValue = 'Quick side question'
    rerender({ draft: draftValue })
    act(() => {
      result.current.promptStash?.onRestore()
    })
    expect(draftValue).toBe(longDraft)
    expect(promptStashStore.peek('wt-1')?.text).toBe('Quick side question')
  })
})
