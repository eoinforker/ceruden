// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NotesSendAgentTarget } from '@/lib/agent-session/messaging/notes-send-agent-targets'
import { applyAtmosphere, setSplitSheet } from '../../app-shell/appearance/atmosphere'
import { initScrollFade, observeScrollFade } from '../../lib/scroll-fade'
import {
  addCommentReply,
  addCommentThread,
  deleteCommentThread,
  toggleCommentThreadResolved
} from './comments-store'
import {
  deliverStudioPrompt,
  pickPreferredStudioAgentTarget,
  type StudioDeliveryDeps
} from './studio-agent-delivery'
import { appendStudioScreenshotSection, buildStudioCritiquePrompt } from './studio-critique-prompt'
import { isStudioSupportedRuntime, resolveStudioAnnotateMutex } from './useBrowserPaneStudio'
import { resolveStudioShortcutAction, type StudioShortcutInput } from './useStudioKeyboardShortcuts'
import { shouldResetStudioForInPageNavigation } from './useStudioWebviewBridge'

afterEach(() => {
  window.localStorage.clear()
  document.body.innerHTML = ''
  Reflect.deleteProperty(window, '__CERUDEN_WEB_CLIENT__')
  vi.restoreAllMocks()
})

describe('studio renderer hardening', () => {
  it('filters corrupt localStorage threads and deduplicates IDs without crashing', () => {
    const ws = 'ws-corrupt-test'
    window.localStorage.setItem(
      `perient.studio.comments.v1:${ws}`,
      JSON.stringify([
        {
          id: 'bad-null-anchor',
          body: 'x',
          author: 'a',
          number: 1,
          resolved: false,
          anchor: null,
          replies: []
        },
        {
          id: 'bad-replies',
          body: 'x',
          author: 'a',
          number: 2,
          resolved: false,
          anchor: { selector: 'p', path: 'path-0', textQuote: '' },
          replies: 'nope'
        },
        {
          id: 'bad-number',
          body: 'x',
          author: 'a',
          number: 'nan',
          resolved: false,
          anchor: { selector: 'p', path: 'path-0', textQuote: '' },
          replies: []
        },
        {
          id: 'dup',
          body: 'first',
          author: 'a',
          number: 1,
          resolved: false,
          anchor: { selector: 'h1', path: 'path-0', textQuote: 'Hi' },
          replies: [{ id: 'r1', author: 'b', body: 'ok', createdAt: 1 }, { bad: true }]
        },
        {
          id: 'dup',
          body: 'second',
          author: 'a',
          number: 2,
          resolved: false,
          anchor: { selector: 'h2', path: 'path-1', textQuote: 'Yo' },
          replies: []
        }
      ])
    )

    expect(() => addCommentReply(ws, 'dup', 'reply', 'c')).not.toThrow()
    const created = addCommentThread(ws, {
      pageUrl: 'http://localhost',
      anchor: {
        selector: 'div',
        path: 'path-2',
        textQuote: '',
        textPrefix: '',
        textSuffix: '',
        relX: 0.5,
        relY: 0.5
      },
      body: 'new thread',
      author: 'd'
    })
    expect(created?.number).toBe(2)

    const saved = JSON.parse(
      window.localStorage.getItem(`perient.studio.comments.v1:${ws}`) ?? '[]'
    )
    expect(saved).toHaveLength(2)
    expect(saved[0].replies).toHaveLength(2)

    // Missing threadId should be a no-op (no throw, no extra rewrite).
    const setSpy = vi.spyOn(Storage.prototype, 'setItem')
    addCommentReply(ws, 'missing', 'ignored', 'c')
    toggleCommentThreadResolved(ws, 'missing')
    deleteCommentThread(ws, 'missing')
    expect(setSpy).not.toHaveBeenCalled()
  })

  it('matches pins saved with the earlier element id attribute', () => {
    const ws = 'ws-old-pin'
    const anchor = { path: 'path-0-2', textQuote: '' }
    window.localStorage.setItem(
      `perient.studio.comments.v1:${ws}`,
      JSON.stringify([
        {
          id: 'pin',
          number: 1,
          author: 'a',
          body: 'b',
          resolved: false,
          replies: [],
          anchor: { ...anchor, selector: 'div[data-perient-id="path-0-2"]' }
        }
      ])
    )
    addCommentReply(ws, 'pin', 'still here', 'c')
    const saved = JSON.parse(
      window.localStorage.getItem(`perient.studio.comments.v1:${ws}`) ?? '[]'
    )
    expect(saved[0].anchor.selector).toBe('div[data-ceruden-id="path-0-2"]')
    expect(saved[0].replies).toHaveLength(1)
  })

  it('clamps negative scroll-fade sizes and disconnects ResizeObserver on node removal', async () => {
    const disconnects: number[] = []
    class FakeResizeObserver {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        disconnects.push(1)
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    const container = document.createElement('div')
    const scroller = document.createElement('div')
    scroller.setAttribute('data-ceruden-scroll-fade', 'vertical')
    scroller.style.setProperty('--scroll-fade-start-size', '-12px')
    Object.defineProperty(scroller, 'scrollHeight', { value: 400, configurable: true })
    Object.defineProperty(scroller, 'clientHeight', { value: 100, configurable: true })
    scroller.scrollTop = 50
    container.appendChild(scroller)
    document.body.appendChild(container)

    const disposeInit = initScrollFade(container)
    expect(scroller.style.getPropertyValue('--sf-start')).toBe('0px')

    // Removing the scroller should dispose its ResizeObserver via MutationObserver.
    scroller.remove()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(disconnects).toHaveLength(1)

    // Direct observer also disconnects on dispose.
    const scroller2 = document.createElement('div')
    scroller2.setAttribute('data-ceruden-scroll-fade', 'vertical')
    container.appendChild(scroller2)
    observeScrollFade(scroller2)
    disposeInit()
    expect(disconnects).toHaveLength(2)
  })

  it('does not crash when localStorage.setItem throws or updateSettings rejects', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('false')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => setSplitSheet(true)).not.toThrow()
    expect(() =>
      applyAtmosphere('split', async () => {
        throw new Error('ipc failed')
      })
    ).not.toThrow()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
})

function makeTarget(
  overrides: Partial<NotesSendAgentTarget> & Pick<NotesSendAgentTarget, 'paneKey' | 'tabId'>
): NotesSendAgentTarget {
  return {
    messageTarget: { kind: 'structured-session', sessionId: `sess-${overrides.tabId}` },
    agentType: 'claude',
    tabTitle: overrides.tabId,
    status: 'eligible',
    ...overrides
  }
}

function makeDeps(overrides: Partial<StudioDeliveryDeps> = {}): StudioDeliveryDeps {
  return {
    resolveTarget: () => null,
    captureScreenshot: async () => null,
    sendToAgent: async () => ({ status: 'sent' }),
    copyText: async () => true,
    recordSent: () => {},
    ...overrides
  }
}

function makeShortcut(overrides: Partial<StudioShortcutInput> = {}): StudioShortcutInput {
  return {
    key: '',
    letter: '',
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    isMac: true,
    defaultPrevented: false,
    isComposing: false,
    confirmOpen: false,
    inEscapeOverlay: false,
    isEditable: false,
    inStudio: true,
    belongsToOtherPage: false,
    inOwnedScope: true,
    canUndo: true,
    canRedo: true,
    hasDraftAnchor: false,
    hasSelection: false,
    mode: 'edit',
    ...overrides
  }
}

describe('studio wiring invariants', () => {
  it('picks preferred eligible target: active group > sibling chat > sibling terminal > fallback', () => {
    const disabledChat = makeTarget({ paneKey: 'p-dis', tabId: 't-dis', status: 'disabled' })
    const term = makeTarget({
      paneKey: 'p-term',
      tabId: 'term-1',
      messageTarget: { kind: 'terminal', tabId: 'term-1', leafId: 'leaf-1' }
    })
    const chat = makeTarget({
      paneKey: 'p-chat',
      tabId: 'u-chat',
      messageTarget: { kind: 'structured-session', sessionId: 'sess-1' }
    })
    const unifiedTabs = [
      { id: 'u-term', entityId: 'term-1', contentType: 'terminal' as const },
      { id: 'u-chat', entityId: 'sess-1', contentType: 'agent-session' as const },
      { id: 'u-browser', entityId: 'br-1', contentType: 'browser' as const }
    ]

    expect(pickPreferredStudioAgentTarget([disabledChat])).toBeNull()
    expect(
      pickPreferredStudioAgentTarget([term, chat], {
        activeGroupId: 'g-browser',
        groups: [
          { id: 'g-browser', activeTabId: 'u-browser', recentTabIds: [] },
          { id: 'g-left', activeTabId: 'u-term', recentTabIds: [] },
          { id: 'g-right', activeTabId: 'u-chat', recentTabIds: [] }
        ],
        unifiedTabs
      })?.paneKey
    ).toBe('p-chat')

    expect(
      pickPreferredStudioAgentTarget([term, chat], {
        activeGroupId: 'g-browser',
        groups: [
          { id: 'g-browser', activeTabId: 'u-browser', recentTabIds: [] },
          { id: 'g-left', activeTabId: 'u-term', recentTabIds: [] }
        ],
        unifiedTabs
      })?.paneKey
    ).toBe('p-term')

    expect(
      pickPreferredStudioAgentTarget([term, chat], {
        activeGroupId: 'g-left',
        groups: [
          { id: 'g-left', activeTabId: 'u-term', recentTabIds: [] },
          { id: 'g-right', activeTabId: 'u-chat', recentTabIds: [] }
        ],
        unifiedTabs
      })?.paneKey
    ).toBe('p-term')
  })

  it('delivers directly with screenshot when eligible, and falls back honestly to clipboard', async () => {
    expect(await deliverStudioPrompt({ webview: null, prompt: '   ', deps: makeDeps() })).toEqual({
      kind: 'empty'
    })

    let copiedText = ''
    const noSender = await deliverStudioPrompt({
      webview: null,
      prompt: 'Fix padding',
      deps: makeDeps({
        copyText: async (text) => {
          copiedText = text
          return true
        }
      })
    })
    expect(noSender).toEqual({ kind: 'copied', reason: 'no-sender' })
    expect(copiedText).toBe('Fix padding')

    const noTarget = await deliverStudioPrompt({
      worktreeId: 'wt-1',
      annotationSend: { activeGroupId: 'g-1' },
      webview: null,
      prompt: 'Fix margin',
      deps: makeDeps()
    })
    expect(noTarget).toEqual({ kind: 'copied', reason: 'no-target' })

    let sentPrompt = ''
    let recorded = 0
    const target = makeTarget({ paneKey: 'p-1', tabId: 'u-1', tabTitle: 'Checkout chat' })
    const sent = await deliverStudioPrompt({
      worktreeId: 'wt-1',
      annotationSend: { activeGroupId: 'g-1' },
      webview: null,
      prompt: 'Tighten CTA radius',
      deps: makeDeps({
        resolveTarget: () => target,
        captureScreenshot: async () => '/tmp/ceruden-studio-screenshot.png',
        sendToAgent: async ({ prompt }) => {
          sentPrompt = prompt
          return { status: 'sent' }
        },
        recordSent: () => {
          recorded += 1
        }
      })
    })
    expect(sent).toEqual({ kind: 'sent', targetLabel: 'Checkout chat', withScreenshot: true })
    expect(recorded).toBe(1)
    expect(sentPrompt).toContain('Tighten CTA radius')
    expect(sentPrompt).toContain('`/tmp/ceruden-studio-screenshot.png`')

    // Missing screenshot still delivers without failing the send.
    const sentNoShot = await deliverStudioPrompt({
      worktreeId: 'wt-1',
      annotationSend: { activeGroupId: 'g-1' },
      webview: null,
      prompt: 'Adjust font weight',
      deps: makeDeps({
        resolveTarget: () => target,
        captureScreenshot: async () => null
      })
    })
    expect(sentNoShot).toEqual({
      kind: 'sent',
      targetLabel: 'Checkout chat',
      withScreenshot: false
    })

    // Permission refusal surfaces honestly instead of claiming sent or silently copying.
    let copyCalled = false
    const refused = await deliverStudioPrompt({
      worktreeId: 'wt-1',
      annotationSend: { activeGroupId: 'g-1' },
      webview: null,
      prompt: 'Change border',
      deps: makeDeps({
        resolveTarget: () => target,
        sendToAgent: async () => ({ status: 'permission', code: 'agent-permission' }),
        copyText: async () => {
          copyCalled = true
          return true
        }
      })
    })
    expect(refused.kind).toBe('failed')
    expect(copyCalled).toBe(false)

    // Gone target at send time falls back to clipboard so edits are not dropped.
    const gone = await deliverStudioPrompt({
      worktreeId: 'wt-1',
      annotationSend: { activeGroupId: 'g-1' },
      webview: null,
      prompt: 'Change border',
      deps: makeDeps({
        resolveTarget: () => target,
        sendToAgent: async () => ({ status: 'no-active-terminal', code: 'terminal_gone' })
      })
    })
    expect(gone).toEqual({ kind: 'copied', reason: 'no-target' })
  })

  it('keeps Studio mutex free of async teardown races and hides Studio on paired web', () => {
    // Opening Studio while grab ('copy') is still tearing down keeps Studio open.
    expect(
      resolveStudioAnnotateMutex({ studioOpen: true, activeTool: 'copy', suppressedTool: 'copy' })
    ).toEqual({ nextSuppressedTool: 'copy', shouldCloseStudio: false })
    // Once teardown clears to null, suppression resets.
    expect(
      resolveStudioAnnotateMutex({ studioOpen: true, activeTool: null, suppressedTool: 'copy' })
    ).toEqual({ nextSuppressedTool: null, shouldCloseStudio: false })
    // Subsequent grab/markup activation closes Studio cleanly.
    expect(
      resolveStudioAnnotateMutex({ studioOpen: true, activeTool: 'draw', suppressedTool: null })
    ).toEqual({ nextSuppressedTool: null, shouldCloseStudio: true })
    // Switching to a different tool before teardown finished still closes Studio.
    expect(
      resolveStudioAnnotateMutex({ studioOpen: true, activeTool: 'draw', suppressedTool: 'copy' })
    ).toEqual({ nextSuppressedTool: null, shouldCloseStudio: true })

    expect(isStudioSupportedRuntime()).toBe(true)
    window.__CERUDEN_WEB_CLIENT__ = true
    expect(isStudioSupportedRuntime()).toBe(false)
  })

  it('resolves cross-platform Studio shortcuts while guarding editable inputs, IME, overlays, and Escape order', () => {
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', metaKey: true, isMac: true }))
    ).toBe('undo')
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', ctrlKey: true, isMac: true }))
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', ctrlKey: true, isMac: false }))
    ).toBe('undo')
    expect(
      resolveStudioShortcutAction(
        makeShortcut({ letter: 'z', metaKey: true, shiftKey: true, isMac: true })
      )
    ).toBe('redo')
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', metaKey: true, isEditable: true }))
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', metaKey: true, inOwnedScope: false }))
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', metaKey: true, isComposing: true }))
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ letter: 'z', metaKey: true, canUndo: false }))
    ).toBeNull()

    expect(
      resolveStudioShortcutAction(
        makeShortcut({ key: 'Escape', hasDraftAnchor: true, hasSelection: true, mode: 'comment' })
      )
    ).toBe('cancel-draft')
    expect(
      resolveStudioShortcutAction(
        makeShortcut({ key: 'Escape', hasDraftAnchor: false, mode: 'comment' })
      )
    ).toBe('exit-comment')
    expect(
      resolveStudioShortcutAction(makeShortcut({ key: 'Escape', hasSelection: true, mode: 'edit' }))
    ).toBe('clear-selection')
    expect(resolveStudioShortcutAction(makeShortcut({ key: 'Escape', mode: 'edit' }))).toBe('close')
    expect(
      resolveStudioShortcutAction(
        makeShortcut({ key: 'Escape', isEditable: true, inStudio: true, hasDraftAnchor: true })
      )
    ).toBe('cancel-draft')
    expect(
      resolveStudioShortcutAction(
        makeShortcut({ key: 'Escape', isEditable: true, inStudio: false, hasDraftAnchor: true })
      )
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ key: 'Escape', confirmOpen: true }))
    ).toBeNull()
    expect(
      resolveStudioShortcutAction(makeShortcut({ key: 'Escape', inEscapeOverlay: true }))
    ).toBeNull()
  })

  it('builds a clear 5-lane critique brief without confusing Designer (0%) and distinguishes SPA route vs hash nav', () => {
    const t = ((_key: string, fallback: string) => fallback) as Parameters<
      typeof buildStudioCritiquePrompt
    >[0]['t']
    const brief = buildStudioCritiquePrompt({
      pageUrl: 'http://localhost:3000/pricing',
      viewport: 'desktop',
      t
    })
    expect(brief).not.toContain('Designer (0%)')
    expect(brief).toContain('**Designer** (advisory lead, unweighted in composite)')
    expect(brief).toContain('**Critic** (40% composite weight)')
    expect(brief).toContain('**Brand** (20% composite weight)')
    expect(brief).toContain('**Accessibility** (20% composite weight)')
    expect(brief).toContain('**Copy** (20% composite weight)')

    expect(appendStudioScreenshotSection('Hello', '/tmp/a`b.png')).toContain('``/tmp/a`b.png``')

    expect(
      shouldResetStudioForInPageNavigation('http://localhost:3000/a', 'http://localhost:3000/a#top')
    ).toBe(false)
    expect(
      shouldResetStudioForInPageNavigation('http://localhost:3000/a', 'http://localhost:3000/b')
    ).toBe(true)
    expect(shouldResetStudioForInPageNavigation(null, 'http://localhost:3000/a')).toBe(false)
  })
})
