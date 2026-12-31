import { describe, expect, it } from 'vitest'
import {
  buildApplyOverridesScript,
  buildApplyTextScript,
  buildDestroyBridgeScript,
  buildStudioEditBridgeScript,
  buildResetElementPatch,
  buildRuntimeOverridesCss,
  buildStylePatch,
  buildTextPatch,
  clearEditHistory,
  computeWeightedComposite,
  countPendingEdits,
  createInitialCritiqueState,
  createManualEditHistory,
  CRITIQUE_PANELIST_ROLES,
  CRITIQUE_ROLE_WEIGHTS,
  critiqueReducer,
  escapeCssAttrValue,
  formatCommentThreadsForAgent,
  formatEditPatchesForAgent,
  getCritiqueScoreHistory,
  MANUAL_EDIT_STYLE_PROPS,
  parseBridgeConsoleMessage,
  STUDIO_BRIDGE_PREFIX,
  pushEditPatch,
  redoEditPatch,
  resolveAnchorStatus,
  sanitizeCssSelector,
  sanitizeCssValue,
  STUDIO_VIEWPORT_PRESETS,
  undoEditPatch,
  type CommentAnchor,
  type CommentThread
} from '../index'

describe('studio core — edit-mode', () => {
  it('exposes exactly 36 curated style properties and viewport presets', () => {
    expect(MANUAL_EDIT_STYLE_PROPS).toHaveLength(36)
    expect(new Set(MANUAL_EDIT_STYLE_PROPS).size).toBe(36)
    expect(STUDIO_VIEWPORT_PRESETS.fluid).toBeNull()
    expect(STUDIO_VIEWPORT_PRESETS.desktop).toMatchObject({ width: 1440, height: 900 })
    expect(STUDIO_VIEWPORT_PRESETS.tablet).toMatchObject({ width: 820, height: 1180 })
    expect(STUDIO_VIEWPORT_PRESETS.mobile).toMatchObject({ width: 390, height: 844 })
  })

  it('sanitizes CSS values against injection and breakout attempts', () => {
    expect(sanitizeCssValue('16px')).toBe('16px')
    expect(sanitizeCssValue('#0c3723')).toBe('#0c3723')
    expect(sanitizeCssValue('rgb(12 55 35 / 0.85)')).toBe('rgb(12 55 35 / 0.85)')
    expect(sanitizeCssValue('0 8px 24px -6px oklch(0 0 0 / 0.12)')).toBe(
      '0 8px 24px -6px oklch(0 0 0 / 0.12)'
    )
    expect(sanitizeCssValue('red; </style><script>alert(1)</script>')).toBeNull()
    expect(sanitizeCssValue('10px</STYLE>body{display:none}')).toBeNull()
    expect(sanitizeCssValue('expression(alert(1))')).toBeNull()
    expect(sanitizeCssValue('url(javascript:alert(1))')).toBeNull()
    expect(sanitizeCssValue('url(data:text/html,<script>alert(1)</script>)')).toBeNull()
    expect(sanitizeCssValue('1px solid red; background: blue')).toBeNull()
    expect(sanitizeCssValue('rgb(0, 0, 0')).toBeNull()
    expect(sanitizeCssValue('')).toBeNull()

    expect(sanitizeCssSelector('button.cta')).toBe('button.cta')
    expect(sanitizeCssSelector('a { color: red }')).toBeNull()
    expect(sanitizeCssSelector('a</style>')).toBeNull()
  })

  it('supports deterministic undo, redo, reset, and CSS override generation', () => {
    let history = createManualEditHistory()
    const p1 = buildStylePatch({
      targetId: 'path-0-2',
      selector: 'button.cta',
      label: 'button.cta',
      styles: {
        borderRadius: '999px',
        paddingLeft: '20px',
        color: 'red; </style><script>x()</script>'
      }
    })
    history = pushEditPatch(history, p1)
    expect(countPendingEdits(history.present)).toBe(2)

    const p2 = buildStylePatch({
      targetId: 'path-0-2',
      selector: 'button.cta',
      label: 'button.cta',
      styles: { borderRadius: '12px' }
    })
    history = pushEditPatch(history, p2)
    expect(countPendingEdits(history.present)).toBe(2)

    const css = buildRuntimeOverridesCss(history.present)
    expect(css).toContain('[data-ceruden-id="path-0-2"]')
    expect(css).not.toContain('button.cta')
    expect(css).toContain('border-radius: 12px !important;')
    expect(css).toContain('padding-left: 20px !important;')
    expect(css).not.toContain('</style>')

    const undone = undoEditPatch(history)
    expect(buildRuntimeOverridesCss(undone.present)).toContain('border-radius: 999px !important;')

    const redone = redoEditPatch(undone)
    expect(buildRuntimeOverridesCss(redone.present)).toContain('border-radius: 12px !important;')

    const reset = pushEditPatch(
      redone,
      buildResetElementPatch({ targetId: 'path-0-2', selector: 'button.cta', label: 'button.cta' })
    )
    expect(countPendingEdits(reset.present)).toBe(0)
    expect(buildRuntimeOverridesCss(reset.present)).toBe('')

    const cleared = clearEditHistory(redone)
    expect(cleared.present).toHaveLength(0)
    expect(undoEditPatch(cleared).present).toHaveLength(2)
  })

  it('formats style and text edits into Markdown for an agent thread', () => {
    const patches = [
      buildStylePatch({
        targetId: 'path-0-1',
        selector: 'button.cta',
        label: 'button.cta',
        styles: { backgroundColor: '#0c3723', borderRadius: '999px' }
      }),
      buildTextPatch({
        targetId: 'path-0-1',
        selector: 'button.cta',
        label: 'button.cta',
        previousText: 'Continue',
        value: 'Continue to payment'
      })
    ]
    const md = formatEditPatchesForAgent(patches, 'http://localhost:5173/checkout')
    expect(md).toContain('http://localhost:5173/checkout')
    expect(md).toContain('button.cta')
    expect(md).toContain('"Continue" -> "Continue to payment"')
    expect(md).toContain('background-color: #0c3723;')
    expect(md).toContain('border-radius: 999px;')
    expect(formatEditPatchesForAgent([], 'http://localhost:5173')).toBe('')
  })

  it('builds safe bridge scripts and strictly validates console messages with nonce', () => {
    const script = buildStudioEditBridgeScript('nonce-123', 'edit')
    expect(script).toContain('"nonce-123"')
    expect(script).toContain('__cerudenStudio')
    expect(script).not.toContain('new Function')

    const overrideScript = buildApplyOverridesScript('a{color:red}')
    expect(overrideScript).toContain('ceruden-manual-edit-overrides')
    expect(overrideScript).toContain('textContent')

    expect(parseBridgeConsoleMessage('unrelated log', 'nonce-123')).toBeNull()
    expect(parseBridgeConsoleMessage(`${STUDIO_BRIDGE_PREFIX}{invalid`, 'nonce-123')).toBeNull()
    expect(
      parseBridgeConsoleMessage(
        `${STUDIO_BRIDGE_PREFIX}${JSON.stringify({ nonce: 'wrong', type: 'ready' })}`,
        'nonce-123'
      )
    ).toBeNull()
    expect(
      parseBridgeConsoleMessage(
        `${STUDIO_BRIDGE_PREFIX}${JSON.stringify({ nonce: 'nonce-123', type: 'ready' })}`,
        'nonce-123'
      )
    ).toEqual({ nonce: 'nonce-123', type: 'ready' })
    expect(
      parseBridgeConsoleMessage(
        `${STUDIO_BRIDGE_PREFIX}${JSON.stringify({
          nonce: 'nonce-123',
          type: 'text-commit',
          targetId: 'path-0',
          selector: 'h1',
          value: 'Hello'
        })}`,
        'nonce-123'
      )
    ).toEqual({
      nonce: 'nonce-123',
      type: 'text-commit',
      targetId: 'path-0',
      selector: 'h1',
      value: 'Hello'
    })
  })
})

describe('studio core — anchored comments', () => {
  const baseAnchor: CommentAnchor = {
    elementId: 'path-0-2',
    selector: 'button.cta',
    path: 'path-0-2',
    textQuote: 'Continue to payment',
    textPrefix: 'Promo EU20',
    textSuffix: 'Cancel',
    relX: 0.5,
    relY: 0.5,
    rect: { x: 100, y: 200, width: 200, height: 40 }
  }

  it('resolves anchored, stale, and lost drift states accurately', () => {
    const anchored = resolveAnchorStatus(baseAnchor, [
      {
        elementId: 'path-0-2',
        selector: 'button.cta',
        path: 'path-0-2',
        textQuote: 'Continue to payment',
        rect: { x: 100, y: 200, width: 200, height: 40 }
      }
    ])
    expect(anchored.status).toBe('anchored')

    const staleMoved = resolveAnchorStatus(baseAnchor, [
      {
        elementId: 'path-0-5',
        selector: 'button.primary',
        path: 'path-0-5',
        textQuote: 'Continue to payment',
        textPrefix: 'Promo EU20',
        textSuffix: 'Cancel',
        rect: { x: 100, y: 260, width: 200, height: 40 }
      }
    ])
    expect(staleMoved.status).toBe('stale')
    expect(staleMoved.candidate?.path).toBe('path-0-5')

    const staleTextChanged = resolveAnchorStatus(baseAnchor, [
      {
        elementId: 'path-0-2',
        selector: 'button.cta',
        path: 'path-0-2',
        textQuote: 'Place order now',
        rect: { x: 100, y: 200, width: 200, height: 40 }
      }
    ])
    expect(staleTextChanged.status).toBe('stale')

    const lost = resolveAnchorStatus(baseAnchor, [
      {
        elementId: 'path-9',
        selector: 'footer.legal',
        path: 'path-9',
        textQuote: 'Privacy policy',
        rect: { x: 0, y: 2000, width: 800, height: 60 }
      }
    ])
    expect(lost.status).toBe('lost')
    expect(lost.candidate).toBeNull()
  })

  it('formats only open threads by default into Markdown for an agent', () => {
    const threads: CommentThread[] = [
      {
        id: 't1',
        workspaceId: 'ws-1',
        pageUrl: 'http://localhost:5173/checkout',
        number: 1,
        anchor: baseAnchor,
        status: 'anchored',
        body: 'Make the CTA a full pill.',
        author: 'Maya',
        resolved: false,
        replies: [{ id: 'r1', author: 'Eoin', body: 'Also check Hazel contrast.', createdAt: 2 }],
        createdAt: 1,
        updatedAt: 2
      },
      {
        id: 't2',
        workspaceId: 'ws-1',
        pageUrl: 'http://localhost:5173/checkout',
        number: 2,
        anchor: { ...baseAnchor, selector: 'h1.title', textQuote: 'Checkout' },
        body: 'Already done.',
        author: 'Maya',
        resolved: true,
        replies: [],
        createdAt: 1,
        updatedAt: 1
      }
    ]
    const md = formatCommentThreadsForAgent(threads, 'http://localhost:5173/checkout')
    expect(md).toContain('#1 · `button.cta` (anchored)')
    expect(md).toContain('Make the CTA a full pill.')
    expect(md).toContain('Also check Hazel contrast.')
    expect(md).not.toContain('Already done.')
  })
})

describe('studio core — critique theater reducer', () => {
  it('computes weighted composite matching frozen v1 weights', () => {
    expect(CRITIQUE_ROLE_WEIGHTS).toEqual({
      designer: 0,
      critic: 0.4,
      brand: 0.2,
      a11y: 0.2,
      copy: 0.2
    })
    expect(
      computeWeightedComposite({
        designer: 1, // weight 0.0 -> ignored
        critic: 8.5,
        brand: 9,
        a11y: 10,
        copy: 8
      })
    ).toBe(8.8)
    expect(computeWeightedComposite({ designer: 9.5 })).toBeNull()
  })

  it('tracks rounds, score history, sticky terminal phases, and interrupt', () => {
    let state = createInitialCritiqueState()
    state = critiqueReducer(state, {
      type: 'run_started',
      runId: 'run-1',
      cast: [...CRITIQUE_PANELIST_ROLES],
      maxRounds: 3,
      threshold: 8.5,
      scale: 10
    })
    expect(state.phase).toBe('running')

    state = critiqueReducer(state, {
      type: 'panelist_open',
      runId: 'run-1',
      round: 1,
      role: 'critic'
    })
    state = critiqueReducer(state, {
      type: 'panelist_must_fix',
      runId: 'run-1',
      round: 1,
      role: 'critic',
      text: 'Increase CTA contrast in Hazel.'
    })
    state = critiqueReducer(state, {
      type: 'panelist_close',
      runId: 'run-1',
      round: 1,
      role: 'critic',
      score: 7.5
    })
    state = critiqueReducer(state, {
      type: 'round_end',
      runId: 'run-1',
      round: 1,
      composite: 7.8,
      decision: 'continue',
      reason: 'Below threshold'
    })

    expect(state.phase === 'running' && state.activeRound).toBe(2)
    expect(getCritiqueScoreHistory(state)).toEqual([
      { round: 1, composite: 7.8, meetsThreshold: false }
    ])

    // Ignore events from a different runId
    const ignored = critiqueReducer(state, {
      type: 'failed',
      runId: 'run-other',
      cause: 'total_timeout'
    })
    expect(ignored.phase).toBe('running')

    // Terminal phase: interrupted is sticky
    const interrupted = critiqueReducer(state, {
      type: 'interrupted',
      runId: 'run-1',
      bestRound: 1,
      composite: 7.8
    })
    expect(interrupted.phase).toBe('interrupted')

    const afterLateShip = critiqueReducer(interrupted, {
      type: 'ship',
      runId: 'run-1',
      round: 2,
      composite: 9.2,
      status: 'shipped',
      summary: 'Should be ignored'
    })
    expect(afterLateShip.phase).toBe('interrupted')

    // Late parser_warning is still accepted
    const afterWarning = critiqueReducer(interrupted, {
      type: 'parser_warning',
      runId: 'run-1',
      kind: 'weak_debate',
      position: 42
    })
    expect(afterWarning.phase === 'interrupted' && afterWarning.warnings).toHaveLength(1)

    // New run_started resets cleanly
    const restarted = critiqueReducer(interrupted, {
      type: 'run_started',
      runId: 'run-2',
      cast: [...CRITIQUE_PANELIST_ROLES],
      maxRounds: 2,
      threshold: 8,
      scale: 10
    })
    expect(restarted.phase).toBe('running')
    expect(restarted.phase === 'running' && restarted.rounds).toHaveLength(0)

    // Reset returns to idle
    expect(critiqueReducer(restarted, { type: '__reset__' })).toEqual({ phase: 'idle' })
  })

  it('rejects CSS bypasses, caps bridge payloads, guards synthetic anchors, and hardens critique reducer', () => {
    for (const bad of [
      '\\75rl(\\6a avascript:alert(1))',
      'u\\72 l(file:///etc/passwd)',
      'url(https://evil.com/leak)',
      'url("https://evil.com/leak")',
      'image-set(url(a.png) 1x)',
      '-webkit-image-set("a.png" 1x)',
      'src("https://evil.com/a.png")',
      'cross-fade(url(a.png), url(b.png), 50%)'
    ]) {
      expect(sanitizeCssValue(bad)).toBeNull()
    }
    expect(sanitizeCssSelector('div:not(')).toBeNull()
    expect(sanitizeCssSelector('@font-face')).toBeNull()
    expect(sanitizeCssSelector('div\\3a hover')).toBeNull()
    expect(escapeCssAttrValue('a</style>b"c')).toBe('a/styleb\\"c')

    const parsedSelect = parseBridgeConsoleMessage(
      `${STUDIO_BRIDGE_PREFIX}${JSON.stringify({
        nonce: 'n',
        type: 'select',
        element: {
          id: 'x'.repeat(800),
          selector: 'button',
          path: 'path-0',
          tagName: 'button',
          label: 'button',
          kind: 'text',
          rect: { x: 0, y: 0, width: 10, height: 10 },
          styles: { color: 'url("https://evil.example/hit")', backgroundColor: '#fff' }
        }
      })}`,
      'n'
    )
    expect(parsedSelect?.type).toBe('select')
    if (parsedSelect?.type === 'select') {
      expect(parsedSelect.element.id.length).toBeLessThanOrEqual(512)
      expect(parsedSelect.element.styles.color).toBe('')
      expect(parsedSelect.element.styles.backgroundColor).toBe('#fff')
    }

    const huge = `${STUDIO_BRIDGE_PREFIX}${' '.repeat(270_000)}{}`
    expect(parseBridgeConsoleMessage(huge, 'n')).toBeNull()

    const manyCandidates = Array.from({ length: 300 }, (_, i) => ({
      elementId: `e-${i}`,
      selector: 'p',
      path: `path-${i}`,
      textQuote: 't',
      rect: { x: 0, y: i, width: 10, height: 10 }
    }))
    const parsedAnchors = parseBridgeConsoleMessage(
      `${STUDIO_BRIDGE_PREFIX}${JSON.stringify({ nonce: 'n', type: 'anchors', candidates: manyCandidates })}`,
      'n'
    )
    expect(parsedAnchors?.type).toBe('anchors')
    if (parsedAnchors?.type === 'anchors') {
      expect(parsedAnchors.candidates).toHaveLength(250)
    }

    const bridge = buildStudioEditBridgeScript('n', 'edit')
    expect(bridge).toContain('children.length===0')
    expect(buildApplyOverridesScript('a{color:red}')).toContain('tagName==="STYLE"')
    expect(buildApplyTextScript('p', 'hi')).toContain('applyText')
    expect(buildDestroyBridgeScript()).toContain('destroy')

    // Synthetic path-* ID does not hijack shifted element when text differs.
    const shifted = resolveAnchorStatus(
      {
        elementId: 'path-0-0',
        selector: 'h1.hero',
        path: 'path-0-0',
        textQuote: 'Welcome home',
        textPrefix: '',
        textSuffix: '',
        relX: 0.5,
        relY: 0.5,
        rect: { x: 0, y: 0, width: 100, height: 40 }
      },
      [
        {
          elementId: 'path-0-0',
          selector: 'div.banner',
          path: 'path-0-0',
          textQuote: 'Sale banner',
          rect: { x: 0, y: 0, width: 100, height: 20 }
        },
        {
          elementId: 'path-0-1',
          selector: 'h1.hero',
          path: 'path-0-1',
          textQuote: 'Welcome home',
          rect: { x: 0, y: Number.NaN, width: 100, height: 40 }
        }
      ]
    )
    expect(shifted.candidate?.selector).toBe('h1.hero')

    const emptied = resolveAnchorStatus(
      {
        elementId: 'stable-id',
        selector: 'h1',
        path: 'path-0',
        textQuote: 'Hello',
        textPrefix: '',
        textSuffix: '',
        relX: 0.5,
        relY: 0.5
      },
      [
        {
          elementId: 'stable-id',
          selector: 'h1',
          path: 'path-0',
          textQuote: '',
          rect: { x: 0, y: 0, width: 1, height: 1 }
        }
      ]
    )
    expect(emptied.status).toBe('stale')

    const editMd = formatEditPatchesForAgent(
      [
        buildStylePatch({
          targetId: 'id1',
          selector: 'a`b\n## inject',
          label: 'lbl\n## inject',
          styles: { color: 'red' }
        })
      ],
      'https://example.com\n## injected'
    )
    expect(editMd).not.toMatch(/^## inject/m)

    // Critique reducer hardening.
    expect(computeWeightedComposite({ critic: -5, brand: 99 })).toBe(3.33)
    expect(Number.isFinite(computeWeightedComposite({ critic: 1e308, brand: 1e308 }, 1e308))).toBe(
      true
    )

    let st = critiqueReducer(createInitialCritiqueState(), {
      type: 'run_started',
      runId: 'r1',
      cast: ['critic', 'critic', '__proto__' as 'critic'],
      maxRounds: 3,
      threshold: 8,
      scale: 10
    })
    expect(st.phase === 'running' && st.config.cast).toEqual(['critic'])
    st = critiqueReducer(st, {
      type: 'panelist_open',
      runId: 'r1',
      round: Number.NaN,
      role: 'critic'
    })
    st = critiqueReducer(st, { type: 'panelist_open', runId: 'r1', round: 2, role: 'critic' })
    st = critiqueReducer(st, {
      type: 'panelist_open',
      runId: 'r1',
      round: 2,
      role: '__proto__' as 'critic'
    })
    st = critiqueReducer(st, {
      type: 'panelist_must_fix',
      runId: 'r1',
      round: 2,
      role: 'critic',
      text: 'Fix'
    })
    st = critiqueReducer(st, {
      type: 'panelist_must_fix',
      runId: 'r1',
      round: 2,
      role: 'critic',
      text: 'Fix'
    })
    expect(st.phase === 'running' && st.rounds[0]?.mustFix).toBe(1)
    st = critiqueReducer(st, {
      type: 'panelist_close',
      runId: 'r1',
      round: 2,
      role: 'brand',
      score: 9
    })
    expect(st.phase === 'running' && st.activePanelist).toBe('critic')
    st = critiqueReducer(st, {
      type: 'round_end',
      runId: 'r1',
      round: 1,
      composite: 7,
      decision: 'continue',
      reason: 'late'
    })
    expect(st.phase === 'running' && st.activeRound).toBe(2)
    st = critiqueReducer(st, {
      type: 'ship',
      runId: 'r1',
      round: 2,
      composite: 9,
      status: 'shipped',
      summary: 'ok'
    })
    const replayed = critiqueReducer(st, {
      type: 'run_started',
      runId: 'r1',
      cast: ['critic'],
      maxRounds: 1,
      threshold: 1,
      scale: 10
    })
    expect(replayed.phase).toBe('shipped')
  })
})
