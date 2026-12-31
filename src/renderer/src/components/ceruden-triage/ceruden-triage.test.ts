// @vitest-environment happy-dom
import { createElement } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CERUDEN_COMMAND_ACTIONS,
  CERUDEN_UNDO_WINDOW_MS,
  CerudenDesktopTriageShelf,
  CerudenMultiModelFanout,
  CerudenSecretRequestCard,
  createCerudenCommandRegistry,
  filterCerudenCommands,
  getShelfCounts,
  isValidOnePasswordRef,
  maskSecretValue,
  toggleFanoutModelSelection,
  useCerudenDesktopTriageStore
} from './index'

beforeEach(() => {
  useCerudenDesktopTriageStore.getState().reset()
})

afterEach(() => {
  cleanup()
})

describe('ceruden-desktop-triage-store', () => {
  it('supports settleAndAdvance, 5-second undo window, and early-wake on approval/error', () => {
    const store = useCerudenDesktopTriageStore.getState()
    store.setThreads([
      { id: 't1', title: 'Fix CSS tokens', shelf: 'active', updatedAt: 300 },
      { id: 't2', title: 'Audit SARIF export', shelf: 'active', updatedAt: 200 },
      { id: 't3', title: 'Snoozed job', shelf: 'snoozed', snoozeUntil: 10_000, updatedAt: 100 }
    ])
    store.selectThread('t1')

    const nextId = useCerudenDesktopTriageStore.getState().settleAndAdvance('t1', 1_000)
    expect(nextId).toBe('t2')
    expect(getShelfCounts(useCerudenDesktopTriageStore.getState().threads)).toEqual({
      pinned: 0,
      active: 1,
      working: 0,
      snoozed: 1,
      settled: 1
    })

    // Undo within 5-second window restores t1 to active and selection back to t1.
    const undone = useCerudenDesktopTriageStore
      .getState()
      .undoLast(1_000 + CERUDEN_UNDO_WINDOW_MS - 10)
    expect(undone?.threadId).toBe('t1')
    expect(useCerudenDesktopTriageStore.getState().selectedThreadId).toBe('t1')
    expect(useCerudenDesktopTriageStore.getState().threads.find((t) => t.id === 't1')?.shelf).toBe(
      'active'
    )

    // Expired undo past 5 seconds returns null.
    useCerudenDesktopTriageStore.getState().settleAndAdvance('t1', 2_000)
    expect(
      useCerudenDesktopTriageStore.getState().undoLast(2_000 + CERUDEN_UNDO_WINDOW_MS + 1)
    ).toBeNull()

    // Early-wake promotes snoozed thread on approval or error.
    expect(useCerudenDesktopTriageStore.getState().wakeThreadEarly('t3', 'approval', 3_000)).toBe(
      true
    )
    const woken = useCerudenDesktopTriageStore.getState().threads.find((t) => t.id === 't3')
    expect(woken?.shelf).toBe('active')
    expect(woken?.hasPendingApproval).toBe(true)
  })
})

describe('CerudenDesktopTriageShelf, MultiModelFanout, CommandActions, SecretRequestCard', () => {
  it('renders shelves, settles & advances, and undoes via mod+z', () => {
    useCerudenDesktopTriageStore.getState().setThreads([
      { id: 'a1', title: 'Thread A', shelf: 'active', updatedAt: 200 },
      { id: 'a2', title: 'Thread B', shelf: 'active', updatedAt: 100 }
    ])
    useCerudenDesktopTriageStore.getState().selectThread('a1')
    const onAdvance = vi.fn()
    render(createElement(CerudenDesktopTriageShelf, { onAdvanceThread: onAdvance }))

    fireEvent.click(screen.getByRole('button', { name: /Settle & advance/i }))
    expect(onAdvance).toHaveBeenCalledWith('a2')
    expect(screen.getByRole('status')).toBeTruthy()

    act(() => {
      fireEvent.keyDown(window, { key: 'z', metaKey: true })
    })
    expect(onAdvance).toHaveBeenLastCalledWith('a1')
  })

  it('supports Shift-click 2-4 model selection and parallel fan-out launch', () => {
    expect(toggleFanoutModelSelection(['claude'], 'codex', { shiftKey: true })).toEqual([
      'claude',
      'codex'
    ])
    expect(toggleFanoutModelSelection(['claude', 'codex'], 'gemini', { shiftKey: false })).toEqual([
      'gemini'
    ])

    const onLaunch = vi.fn()
    render(
      createElement(CerudenMultiModelFanout, {
        defaultSelectedIds: ['claude'],
        prompt: 'Refactor HUD layout',
        onLaunchFanout: onLaunch
      })
    )
    fireEvent.click(screen.getByRole('button', { name: /Codex/i }), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: /omp/i }), { shiftKey: true })
    fireEvent.click(screen.getByRole('button', { name: /Fan out \(3\)/i }))
    expect(onLaunch).toHaveBeenCalledTimes(1)
    expect(onLaunch.mock.calls[0][0].map((m: { id: string }) => m.id)).toEqual([
      'claude',
      'codex',
      'omp'
    ])
    expect(onLaunch.mock.calls[0][1]).toBe('Refactor HUD layout')
  })

  it('exposes all 11 Ceruden Cmd+K commands and filters by keywords', () => {
    expect(CERUDEN_COMMAND_ACTIONS).toHaveLength(11)
    expect(filterCerudenCommands('tailscale serve').map((c) => c.id)).toEqual([
      'ceruden.tailscale.serve'
    ])
    expect(filterCerudenCommands('tailscale').map((c) => c.id)).toContain('ceruden.tailscale.serve')
    expect(filterCerudenCommands('colab').map((c) => c.id)).toEqual(['ceruden.runners.open'])
    const spy = vi.fn()
    const registry = createCerudenCommandRegistry({ 'ceruden.atmosphere.switch': spy })
    void registry.find((c) => c.id === 'ceruden.atmosphere.switch')?.run()
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('validates 1Password op:// references and wipes direct secret input after submit', async () => {
    expect(isValidOnePasswordRef('op://Engineering/OpenAI/api-key')).toBe(true)
    expect(isValidOnePasswordRef('https://example.com')).toBe(false)
    expect(maskSecretValue('sk-live-99')).toContain('99')

    const onVerify = vi.fn(async () => ({ ok: true, message: 'Token verified' }))
    const onSubmit = vi.fn()
    render(
      createElement(CerudenSecretRequestCard, {
        envVar: 'OPENAI_API_KEY',
        reason: 'Needed to run eval suite.',
        onVerify,
        onSubmit
      })
    )
    const input = screen.getByLabelText(/Secret value for OPENAI_API_KEY/i) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'test-secret-1234' } })
    fireEvent.click(screen.getByRole('button', { name: /Verify/i }))
    await waitFor(() => expect(screen.getByText('Token verified')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: /Provide secret/i }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        mode: 'direct',
        envVar: 'OPENAI_API_KEY',
        value: 'test-secret-1234'
      })
    )
    expect(input.value).toBe('')
  })
})
